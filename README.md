# Wrapalign Text 📐✍️

> **Figma plugin to wrap, flow, and align text inside arbitrary vector shapes.**

Figma's native text boxes are strictly rectangular. **Wrapalign Text** solves this by analyzing the exact contour and boundary of any vector shape (triangles, polygons, stars, ellipses, custom drawn vectors, and boolean operations) and dynamically formatting text line-by-line to fit perfectly inside the shape's boundaries.

---

## ✨ Features

- **Arbitrary Shape Support**: Works with `VECTOR`, `POLYGON`, `STAR`, `ELLIPSE`, `RECTANGLE`, and `BOOLEAN_OPERATION` shapes.
- **Intelligent Scanline Slicing**: Calculates boundary intersections $(leftX, rightX)$ along the vertical $Y$-axis at precise `lineHeight` increments.
- **Multi-Alignment Support**:
  - **Left**: Anchors text to the left contour of the shape.
  - **Center**: Centers text symmetrically within the shape's horizontal width profile.
  - **Right**: Right-aligns text against the right contour.
  - **Justified**: Distributes text evenly across the shape's boundaries.
- **Inner Padding / Inset Control**: Adjust spacing so text doesn't clash with shape strokes and borders.
- **Typography Controls**: Choose font family, font style, font size, and customizable line heights.
- **Clean Document Hierarchy**: Wraps generated text lines inside a neat transparent container `FrameNode` and optionally groups it directly with the original shape.
- **Shape Diagnostic Inspector**: Includes a dedicated *Shape Slices* tab to view slice widths and geometry stats down the vertical axis.

---

## 🚀 Installation & Usage in Figma

### Import into Figma
1. Clone or download this repository to your local machine:
   ```bash
   git clone https://github.com/vow-sta-n/wrapalign_text.git
   ```
2. Open Figma Desktop App.
3. Go to **Plugins** $\rightarrow$ **Development** $\rightarrow$ **Import plugin from manifest...**.
4. Select the [`manifest.json`](manifest.json) file in this repository.

### How to Use
1. Select any vector shape or polygon on your Figma canvas.
2. Open the **Wrapalign Text** plugin.
3. Enter or paste your text (or choose one of the quick sample presets).
4. Configure your typography and layout settings:
   - **Font Size & Line Height**
   - **Text Alignment** (Left, Center, Right, Justify)
   - **Shape Inset / Padding** (px)
   - **Group with original shape** (toggle)
5. Click **✍️ Wrap Text**.

---

## 🛠️ Development

### Prerequisites
- [Node.js](https://nodejs.org/) (version 16 or newer)
- [npm](https://www.npmjs.com/)

### Setup
Install dependencies:
```bash
npm install
```

### Build TypeScript
Compile TypeScript (`code.ts`) into JavaScript (`code.js`):
```bash
npm run build
```

### Watch Mode
Automatically recompile on file changes:
```bash
npm run watch
```

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).
