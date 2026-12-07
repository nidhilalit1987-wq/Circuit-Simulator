# CircuitLand Lab

Build a 100% offline, client-side mobile-first touch web app (PWA & Capacitor-ready for the Google Play Store) named CircuitLand with zero backend servers, zero user accounts, and 100% of components and workspace size completely free. Launch directly into the workspace canvas.



1. Client-Side SPICE Simulation & Fault Warnings (Double-Tap to Learn):

- Implement a real-time client-side SPICE solver (Modified Nodal Analysis / WebAssembly SPICE) supporting DC, AC, and transient analysis.

- Short-Circuit Warning Badges ("S"):

  * Direct 0Ω wire short across a power source: Always display a Red warning triangle/badge with the letter "S" in both Ideal and Realistic modes (because 0Ω causes a SPICE matrix math failure).

  * Resistive short (only resistors across power with no functional load / excessive drain): Display a Yellow warning triangle/badge with the letter "S" in Realistic mode only; hide the Yellow "S" in Ideal mode.

- Blown Parts & Protection: In Realistic mode, exceeding voltage, current, power, or reverse-polarity limits (e.g., on Polarized Capacitors or 5V TTL ICs) blows the part, displaying a Cross symbol (✕) over it and opening its path. Blown parts and melted Fuses require tapping "Replace", whereas tripped Circuit Breakers have a "Reset" button.

- Double-Tap Warnings & Parts to Learn: Double-tapping any warning badge (Red "S", Yellow "S", or ✕) opens an educational explanation card detailing what went wrong and how to fix it; double-tapping any component opens its educational info card (or drills down into its internal subcircuit).



2. Touch Canvas, Stretchable Parts & Orthogonal Auto-Routing:

- Support smooth pinch-to-zoom and two-finger pan on a schematic grid.

- Stretchable vs. Fixed Parts: Standard 2-terminal parts (Resistors, Capacitors, Inductors, Diodes, Switches, DC Sources, Motors, Bulbs) have touch-friendly grab handles on their terminals so users can stretch their leads across grid spaces, while multi-pin ICs and Subcircuits keep a fixed rectangular chip footprint.

- Tapping a pin draws clean 90-degree orthogonal wires with magnetic pin snapping and automatic junction dots; moving connected parts keeps wires attached and re-routes them orthogonally.

- Animated DC Motor: Render the DC Motor as a circle with an internal radius line/spoke that physically spins clockwise or counter-clockwise proportional to live voltage/RPM and current direction.



3. Dual Sliders (Spectrum) vs. Double-Tap Keyboard Typing (Anything) & Exact Defaults:

- Dual-Slider Control (Positive SI Spectrum):

  * Slider 1 (Base Value, 1 to 999 Logarithmic): Covers 1 to 999 (1, 10, 100, 999) with decade ticks, fine-tune drag support, and optional E12 value snapping.

  * Slider 2 (SI Prefix): A 14-step slider covering z, a, f, p, n, μ, m, N/A (base unit, 10⁰), k, M, G, T, P, E (Optical Wavelength λ slider is bounded strictly from 1 nm to 1 μm).

- Single-Tap to Resize Slider (3.5 cm ↔ Full Width): Sliders default to a compact short length of 3.5 cm (~132px CSS physical width); single-tapping a slider smoothly expands it to as long as possible (100% of the available screen width) for ultra-fine finger precision, and single-tapping again collapses it back to 3.5 cm.

- Double-Tap Slider to Type Anything (With Physical Domain Safeguards): Double-tapping directly on the slider (or its combined value readout) opens the keyboard allowing the user to type any exact value (positive, zero, negative, or scientific notation), subject only to strict physical bounds: Resistance > 0 Ω, Capacitance > 0 F, Inductance > 0 H, Gain > 1, and Wavelength > 0. Show a friendly inline educational note whenever a value is rarely used in real electronics (e.g., < 0.1 Ω or > 100 MΩ) without blocking the user.

- Default Component Values:

  * Resistor: 1 kΩ

  * Capacitor (Non-Polarized & Polarized): 350 μF

  * Inductor: 1 H

  * Current Source: 35 mA

  * DC Voltage Source / Battery Voltage: 7 V

  * Battery Capacity: Measured strictly in Coulombs (C) with a default of 36 kC, automatically displaying = 10.00 Ah right underneath (1 Ah = 3.6 kC) and simulating discharge over time in Realistic mode.

  * AC Source Frequency: 40 Hz

  * Bulb Power: 60 W

  * Sound Frequency: 110 Hz

  * Gain (G): 100,000

  * Optical Wavelength (λ): 900 nm (configurable to 400 nm in the Side Panel settings)



4. Collapsible Side Panel (SPDT-Style UI Switches, Settings & Themes):

- Build a collapsible Side Panel using miniature SPDT schematic toggle switches (visually flipping a contact blade between throws) for: Basic / Advanced mode, IEC / IEEE symbols, Ideal / Realistic physics, Show Voltage, Show Current, and Default Wavelength (900 nm IR ↔ 400 nm Visible).

- Include sliders in the Side Panel for Time Step (Δt), Simulation Speed, and Current Speed (visual speed of current dots), plus a Themes selector (Classic Dark Lab, Engineering Blueprint, Clean Daylight Paper, Retro Phosphor Oscilloscope, High-Contrast Breadboard).

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/58bce020-1f71-4a75-8b46-e4c908dd531d).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
