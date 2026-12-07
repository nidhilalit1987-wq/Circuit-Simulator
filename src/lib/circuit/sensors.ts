import { useCallback, useEffect, useRef, useState } from "react";
import type { Kind, Part } from "./model";

export interface HardwareReading { value: number; live: boolean; status: string }
interface SensorEventLike { illuminance?: number; x?: number; y?: number; z?: number }
interface SensorLike {
  start(): void;
  stop(): void;
  addEventListener(type: string, callback: () => void): void;
  removeEventListener(type: string, callback: () => void): void;
  onreading?: () => void;
  onerror?: () => void;
}
type SensorConstructor = new (options?: { frequency: number }) => SensorLike;

const SENSOR_API: Partial<Record<Kind, string>> = {
  lightSensor: "AmbientLightSensor",
  magneticSensor: "Magnetometer",
  gyroSensor: "Gyroscope",
};

function magnitude(x = 0, y = 0, z = 0) { return Math.hypot(x, y, z); }

export function useHardwareSensors(parts: Part[]) {
  const [readings, setReadings] = useState<Record<string, HardwareReading>>({});
  const [manual, setManual] = useState<Record<string, boolean>>({});
  const sensors = useRef<Record<string, SensorLike>>({});
  const streams = useRef<Record<string, MediaStream>>({});
  const audioContexts = useRef<Record<string, AudioContext>>({});
  const timers = useRef<Record<string, number>>({});
  const partsRef = useRef(parts); partsRef.current = parts;

  const fallback = useCallback((id: string, status = "Manual slider") => {
    setReadings((old) => ({ ...old, [id]: { value: 0, live: false, status } }));
    setManual((old) => ({ ...old, [id]: true }));
  }, []);

  const startMicrophone = useCallback(async (part: Part) => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) { fallback(part.id, "Microphone unavailable — manual slider"); return; }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streams.current[part.id] = stream;
      const Ctx = window.AudioContext;
      const context = new Ctx();
      audioContexts.current[part.id] = context;
      const analyser = context.createAnalyser(); analyser.fftSize = 1024;
      context.createMediaStreamSource(stream).connect(analyser);
      const data = new Float32Array(analyser.fftSize);
      const sample = () => {
        analyser.getFloatTimeDomainData(data);
        let sum = 0; for (const v of data) sum += v * v;
        const rms = Math.sqrt(sum / data.length);
        const db = Math.max(0, 20 * Math.log10(Math.max(rms, 1e-7)) + 94);
        setReadings((old) => ({ ...old, [part.id]: { value: db, live: true, status: "LIVE microphone" } }));
      };
      sample(); timers.current[part.id] = window.setInterval(sample, 150);
      setManual((old) => ({ ...old, [part.id]: false }));
    } catch {
      fallback(part.id, "Microphone denied — manual slider");
    }
  }, [fallback]);

  const start = useCallback((part: Part) => {
    if (part.kind === "soundSensor") { void startMicrophone(part); return; }
    const apiName = SENSOR_API[part.kind];
    if (!apiName) { fallback(part.id, "No web hardware API — manual slider"); return; }
    try {
      const host = window as unknown as Record<string, unknown>;
      const Constructor = host[apiName] as SensorConstructor | undefined;
      if (!Constructor) { fallback(part.id, `${apiName} unavailable — manual slider`); return; }
      sensors.current[part.id]?.stop();
      const sensor = new Constructor({ frequency: 10 });
      sensors.current[part.id] = sensor;
      sensor.onreading = () => {
        const reading = sensor as unknown as SensorEventLike;
        const value = part.kind === "lightSensor" ? (reading.illuminance ?? 0) / 683 : magnitude(reading.x, reading.y, reading.z);
        setReadings((old) => ({ ...old, [part.id]: { value, live: true, status: `LIVE ${apiName}` } }));
      };
      sensor.onerror = () => fallback(part.id, "Sensor denied — manual slider");
      sensor.start();
      setManual((old) => ({ ...old, [part.id]: false }));
    } catch {
      fallback(part.id, "Sensor permission denied — manual slider");
    }
  }, [fallback, startMicrophone]);

  useEffect(() => {
    const onMotion = (event: DeviceMotionEvent) => {
      const rate = event.rotationRate;
      if (!rate) return;
      const value = magnitude(rate.alpha ?? 0, rate.beta ?? 0, rate.gamma ?? 0) * Math.PI / 180;
      for (const p of partsRef.current) if (p.kind === "gyroSensor" && !sensors.current[p.id]) {
        setReadings((old) => ({ ...old, [p.id]: { value, live: true, status: "LIVE DeviceMotion" } }));
        setManual((old) => ({ ...old, [p.id]: false }));
      }
    };
    window.addEventListener("devicemotion", onMotion);
    return () => window.removeEventListener("devicemotion", onMotion);
  }, []);

  useEffect(() => {
    const present = new Set(parts.map((p) => p.id));
    for (const p of parts) if (p.kind && p.a && !readings[p.id] && (p.kind.endsWith("Sensor") || p.kind === "pressure" || p.kind === "temperature" || p.kind === "humidity")) start(p);
    for (const id of Object.keys(sensors.current)) if (!present.has(id)) { sensors.current[id]?.stop(); delete sensors.current[id]; }
    for (const id of Object.keys(streams.current)) if (!present.has(id)) {
      streams.current[id]?.getTracks().forEach((track) => track.stop()); delete streams.current[id];
      if (timers.current[id]) window.clearInterval(timers.current[id]); delete timers.current[id];
      void audioContexts.current[id]?.close(); delete audioContexts.current[id];
    }
  }, [parts, readings, start]);

  useEffect(() => () => {
    Object.values(sensors.current).forEach((s) => s.stop());
    Object.values(streams.current).forEach((s) => s.getTracks().forEach((track) => track.stop()));
    Object.values(timers.current).forEach((t) => window.clearInterval(t));
    Object.values(audioContexts.current).forEach((c) => { void c.close(); });
  }, []);

  const setManualOverride = useCallback((id: string, enabled: boolean) => {
    setManual((old) => ({ ...old, [id]: enabled }));
    if (!enabled) { const part = partsRef.current.find((p) => p.id === id); if (part) start(part); }
  }, [start]);

  return { readings, manual, start, setManualOverride };
}

export function sensorValue(part: Part, reading?: HardwareReading, manual = true): number {
  return !manual && reading?.live ? reading.value : part.props["value"] ?? 0;
}
