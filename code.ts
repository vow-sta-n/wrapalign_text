/// <reference types="@figma/plugin-typings" />

// Show the plugin UI with Figma theme support
figma.showUI(__html__, { width: 480, height: 700, themeColors: true });

// Listen for messages from the UI
figma.ui.onmessage = async (msg: {
  type: string;
  interval?: number;
  text?: string;
  fontSize?: number;
  lineHeight?: number;
  alignment?: "LEFT" | "CENTER" | "RIGHT" | "JUSTIFIED";
  padding?: number;
  fontFamily?: string;
  fontStyle?: string;
  color?: { r: number; g: number; b: number };
  groupWithShape?: boolean;
}) => {
  if (msg.type === "analyze-shape") {
    const interval = msg.interval || 10;
    const selectionValidation = validateSelection();
    if (!selectionValidation.valid || !selectionValidation.node) {
      figma.ui.postMessage({
        type: "error",
        message: selectionValidation.error,
      });
      return;
    }

    try {
      const results = await analyzeShapeWidth(selectionValidation.node, interval);
      figma.ui.postMessage({
        type: "results",
        data: results,
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error occurred";
      figma.ui.postMessage({
        type: "error",
        message: `Error analyzing shape: ${errorMessage}`,
      });
    }
    return;
  }

  if (msg.type === "wrap-text") {
    const selectionValidation = validateSelection();
    if (!selectionValidation.valid || !selectionValidation.node) {
      figma.ui.postMessage({
        type: "error",
        message: selectionValidation.error,
      });
      return;
    }

    const textToWrap = (msg.text || "").trim();
    if (!textToWrap) {
      figma.ui.postMessage({
        type: "error",
        message: "Please enter text to wrap inside the shape.",
      });
      return;
    }

    const fontSize = Math.max(6, Math.min(200, msg.fontSize || 14));
    const lineHeight = Math.max(fontSize, msg.lineHeight || Math.round(fontSize * 1.4));
    const alignment = msg.alignment || "LEFT";
    const padding = Math.max(0, msg.padding ?? 8);
    const fontFamily = msg.fontFamily || "Inter";
    const fontStyle = msg.fontStyle || "Regular";
    const color = msg.color;
    const groupWithShape = !!msg.groupWithShape;

    try {
      const result = await wrapTextInShape({
        node: selectionValidation.node,
        text: textToWrap,
        fontSize,
        lineHeight,
        alignment,
        padding,
        fontFamily,
        fontStyle,
        color,
        groupWithShape,
      });

      figma.ui.postMessage({
        type: "wrap-success",
        data: result,
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Unknown error occurred";
      figma.ui.postMessage({
        type: "error",
        message: `Error wrapping text: ${errorMessage}`,
      });
    }
    return;
  }

  if (msg.type === "cancel") {
    figma.closePlugin();
  }
};

// Selection validator helper
function validateSelection(): { valid: boolean; node?: SceneNode; error?: string } {
  if (figma.currentPage.selection.length === 0) {
    return { valid: false, error: "Please select a vector shape" };
  }

  if (figma.currentPage.selection.length > 1) {
    return { valid: false, error: "Please select only one vector shape" };
  }

  const selected = figma.currentPage.selection[0];
  const validTypes = [
    "VECTOR",
    "BOOLEAN_OPERATION",
    "STAR",
    "POLYGON",
    "ELLIPSE",
    "RECTANGLE",
  ];

  if (validTypes.indexOf(selected.type) === -1) {
    return {
      valid: false,
      error: "Please select a vector shape (e.g. Vector, Star, Polygon, Ellipse, Rectangle, or Boolean)",
    };
  }

  return { valid: true, node: selected };
}

// Shape geometry analysis
interface Span {
  leftX: number;
  rightX: number;
  width: number;
}

interface ShapeAnalysisResult {
  shapeName: string;
  totalHeight: number;
  totalWidth: number;
  interval: number;
  measurements: Array<{
    yPosition: number;
    yAbsolute: number;
    leftX: number;
    rightX: number;
    width: number;
    intersectionCount: number;
  }>;
}

async function getFlattenedVector(node: SceneNode): Promise<{ flattened: VectorNode; bounds: Rect }> {
  const bounds = node.absoluteBoundingBox;
  if (!bounds) {
    throw new Error("Could not get bounding box of selected shape");
  }

  const clone = node.clone();
  let flattened: VectorNode | null = null;

  try {
    const result = figma.flatten([clone]);
    if (result.type === "VECTOR") {
      flattened = result as VectorNode;
    } else if (result.type === "BOOLEAN_OPERATION") {
      const secondResult = figma.flatten([result]);
      if (secondResult.type === "VECTOR") {
        flattened = secondResult as VectorNode;
      }
    }
  } catch (_e) {
    clone.remove();
    throw new Error("Failed to flatten shape. Try converting to vector first.");
  }

  if (!flattened) {
    clone.remove();
    throw new Error("Could not flatten shape to vector");
  }

  const flattenedBounds = flattened.absoluteBoundingBox;
  if (!flattenedBounds) {
    flattened.remove();
    throw new Error("Could not get bounds of flattened shape");
  }

  return { flattened, bounds: flattenedBounds };
}

async function analyzeShapeWidth(node: SceneNode, interval: number): Promise<ShapeAnalysisResult> {
  const { flattened, bounds } = await getFlattenedVector(node);
  const vectorNetwork = flattened.vectorNetwork;

  if (!vectorNetwork) {
    flattened.remove();
    throw new Error("Could not access vector network data");
  }

  const { vertices, segments } = vectorNetwork;
  const results = [];

  for (let y = bounds.y; y <= bounds.y + bounds.height; y += interval) {
    const spans = getSpansAtY(vertices, segments, bounds, y);
    if (spans.length > 0) {
      // Aggregate span bounds
      const minX = Math.min(...spans.map((s) => s.leftX));
      const maxX = Math.max(...spans.map((s) => s.rightX));
      results.push({
        yPosition: Math.round(y - bounds.y),
        yAbsolute: y,
        leftX: minX,
        rightX: maxX,
        width: maxX - minX,
        intersectionCount: spans.length * 2,
      });
    }
  }

  flattened.remove();

  return {
    shapeName: node.name,
    totalHeight: bounds.height,
    totalWidth: bounds.width,
    interval,
    measurements: results,
  };
}

// Calculate intersection spans at specific Y position
function getSpansAtY(
  vertices: ReadonlyArray<VectorVertex>,
  segments: ReadonlyArray<VectorSegment>,
  bounds: Rect,
  yPosition: number
): Span[] {
  const intersections: number[] = [];

  segments.forEach((segment) => {
    const v1 = vertices[segment.start];
    const v2 = vertices[segment.end];

    const x1 = v1.x * bounds.width + bounds.x;
    const y1 = v1.y * bounds.height + bounds.y;
    const x2 = v2.x * bounds.width + bounds.x;
    const y2 = v2.y * bounds.height + bounds.y;

    const crossesY =
      (y1 <= yPosition && y2 >= yPosition) ||
      (y1 >= yPosition && y2 <= yPosition);

    if (crossesY) {
      if (Math.abs(y1 - y2) < 0.0001) {
        intersections.push(x1, x2);
      } else {
        const t = (yPosition - y1) / (y2 - y1);
        const x = x1 + t * (x2 - x1);
        intersections.push(x);
      }
    }
  });

  if (intersections.length < 2) return [];

  // Sort intersections
  intersections.sort((a, b) => a - b);

  // Remove duplicate close points
  const uniqueX: number[] = [];
  for (let i = 0; i < intersections.length; i++) {
    if (
      uniqueX.length === 0 ||
      Math.abs(intersections[i] - uniqueX[uniqueX.length - 1]) > 0.01
    ) {
      uniqueX.push(intersections[i]);
    }
  }

  if (uniqueX.length < 2) return [];

  // Create spans between paired intersections
  const spans: Span[] = [];
  for (let i = 0; i < uniqueX.length - 1; i += 2) {
    const leftX = uniqueX[i];
    const rightX = uniqueX[i + 1];
    if (rightX - leftX > 1) {
      spans.push({
        leftX,
        rightX,
        width: rightX - leftX,
      });
    }
  }

  // Fallback if odd intersections count
  if (spans.length === 0 && uniqueX.length >= 2) {
    spans.push({
      leftX: uniqueX[0],
      rightX: uniqueX[uniqueX.length - 1],
      width: uniqueX[uniqueX.length - 1] - uniqueX[0],
    });
  }

  return spans;
}

// Load font helper with fallback to Inter
async function loadFontWithFallback(
  family: string,
  style: string
): Promise<FontName> {
  const targetFont: FontName = { family, style };
  try {
    await figma.loadFontAsync(targetFont);
    return targetFont;
  } catch (_e) {
    // Fallback to Inter Regular
    const fallbackFont: FontName = { family: "Inter", style: "Regular" };
    await figma.loadFontAsync(fallbackFont);
    return fallbackFont;
  }
}

interface WrapOptions {
  node: SceneNode;
  text: string;
  fontSize: number;
  lineHeight: number;
  alignment: "LEFT" | "CENTER" | "RIGHT" | "JUSTIFIED";
  padding: number;
  fontFamily: string;
  fontStyle: string;
  color?: { r: number; g: number; b: number };
  groupWithShape?: boolean;
}

interface WrapResult {
  shapeName: string;
  totalLines: number;
  totalWords: number;
  wordsPlaced: number;
  overflowWords: number;
  fontUsed: string;
}

// Core text wrapping engine
async function wrapTextInShape(options: WrapOptions): Promise<WrapResult> {
  const {
    node,
    text,
    fontSize,
    lineHeight,
    alignment,
    padding,
    fontFamily,
    fontStyle,
    color,
    groupWithShape,
  } = options;

  const font = await loadFontWithFallback(fontFamily, fontStyle);

  // Measure shape geometry
  const { flattened, bounds } = await getFlattenedVector(node);
  const vectorNetwork = flattened.vectorNetwork;
  if (!vectorNetwork) {
    flattened.remove();
    throw new Error("Could not inspect vector geometry.");
  }
  const { vertices, segments } = vectorNetwork;

  // Prepare text measurement utility node
  const measureTextNode = figma.createText();
  measureTextNode.fontName = font;
  measureTextNode.fontSize = fontSize;
  measureTextNode.lineHeight = { value: lineHeight, unit: "PIXELS" };
  measureTextNode.textAutoResize = "WIDTH_AND_HEIGHT";
  measureTextNode.visible = false;

  const measureString = (str: string): number => {
    measureTextNode.characters = str || " ";
    return measureTextNode.width;
  };

  // Split text into paragraphs and words
  const paragraphs = text.split(/\r?\n/);
  const wordTokens: string[] = [];
  paragraphs.forEach((p, pIndex) => {
    const words = p.trim().split(/\s+/).filter((w) => w.length > 0);
    words.forEach((w) => wordTokens.push(w));
    if (pIndex < paragraphs.length - 1 && words.length > 0) {
      wordTokens.push("\n"); // Paragraph break marker
    }
  });

  const totalWords = wordTokens.filter((w) => w !== "\n").length;
  let tokenIndex = 0;

  // Create Container Frame for wrapped text lines
  const containerFrame = figma.createFrame();
  containerFrame.name = `${node.name} - Wrapped Text`;
  containerFrame.x = bounds.x;
  containerFrame.y = bounds.y;
  containerFrame.resize(Math.max(1, bounds.width), Math.max(1, bounds.height));
  containerFrame.fills = []; // Transparent background
  containerFrame.clipsContent = false;

  const createdLines: TextNode[] = [];
  const minWidthThreshold = Math.max(fontSize * 1.5, 12);

  // Scan vertically from top to bottom
  const startY = bounds.y + padding;
  const endY = bounds.y + bounds.height - padding;

  for (
    let y = startY;
    y + lineHeight <= endY + lineHeight * 0.25 && tokenIndex < wordTokens.length;
    y += lineHeight
  ) {
    // Check span at the vertical center of the text line
    const centerY = y + lineHeight / 2;
    const spans = getSpansAtY(vertices, segments, bounds, centerY);

    if (spans.length === 0) continue;

    // Pick the widest span at this line (or process each span)
    for (const span of spans) {
      if (tokenIndex >= wordTokens.length) break;

      const leftX = span.leftX + padding;
      const rightX = span.rightX - padding;
      const availableWidth = rightX - leftX;

      if (availableWidth < minWidthThreshold) {
        continue;
      }

      // Collect words that fit into this span
      const lineWords: string[] = [];
      let isParagraphBreak = false;

      while (tokenIndex < wordTokens.length) {
        const nextToken = wordTokens[tokenIndex];

        if (nextToken === "\n") {
          tokenIndex++;
          if (lineWords.length > 0) {
            isParagraphBreak = true;
            break;
          }
          continue;
        }

        const candidateText =
          lineWords.length === 0
            ? nextToken
            : `${lineWords.join(" ")} ${nextToken}`;

        const measuredWidth = measureString(candidateText);

        if (measuredWidth <= availableWidth) {
          lineWords.push(nextToken);
          tokenIndex++;
        } else {
          // If the line is empty and a single word is longer than available width, place it anyway
          if (lineWords.length === 0) {
            lineWords.push(nextToken);
            tokenIndex++;
          }
          break;
        }
      }

      if (lineWords.length === 0) continue;

      const lineText = lineWords.join(" ");

      // Create individual TextNode for this line
      const lineNode = figma.createText();
      lineNode.fontName = font;
      lineNode.fontSize = fontSize;
      lineNode.lineHeight = { value: lineHeight, unit: "PIXELS" };
      lineNode.characters = lineText;

      // Apply fill color
      if (color) {
        lineNode.fills = [
          {
            type: "SOLID",
            color: { r: color.r, g: color.g, b: color.b },
          },
        ];
      }

      // Configure sizing and alignment
      lineNode.y = y - bounds.y;
      lineNode.x = leftX - bounds.x;

      if (alignment === "JUSTIFIED" && !isParagraphBreak && tokenIndex < wordTokens.length) {
        lineNode.textAlignHorizontal = "JUSTIFIED";
        lineNode.resize(Math.max(1, availableWidth), lineHeight);
      } else if (alignment === "CENTER") {
        lineNode.textAlignHorizontal = "CENTER";
        lineNode.resize(Math.max(1, availableWidth), lineHeight);
      } else if (alignment === "RIGHT") {
        lineNode.textAlignHorizontal = "RIGHT";
        lineNode.resize(Math.max(1, availableWidth), lineHeight);
      } else {
        lineNode.textAlignHorizontal = "LEFT";
        lineNode.resize(Math.max(1, availableWidth), lineHeight);
      }

      containerFrame.appendChild(lineNode);
      createdLines.push(lineNode);
    }
  }

  // Cleanup helper node and flattened vector
  measureTextNode.remove();
  flattened.remove();

  // Position containerFrame in document hierarchy
  if (node.parent) {
    node.parent.appendChild(containerFrame);
  }

  // Calculate words placed and overflow
  const placedWords = wordTokens
    .slice(0, tokenIndex)
    .filter((w) => w !== "\n").length;
  const overflowWords = totalWords - placedWords;

  // Group text frame with shape if requested
  if (groupWithShape && node.parent) {
    const parent = node.parent;
    const group = figma.group([node, containerFrame], parent);
    group.name = `${node.name} (Wrapped)`;
    figma.currentPage.selection = [group];
  } else {
    figma.currentPage.selection = [containerFrame];
  }

  // Scroll/zoom into view
  figma.viewport.scrollAndZoomIntoView([containerFrame]);

  return {
    shapeName: node.name,
    totalLines: createdLines.length,
    totalWords,
    wordsPlaced: placedWords,
    overflowWords,
    fontUsed: `${font.family} ${font.style}`,
  };
}

function sendCurrentSelection() {
  const selection = figma.currentPage.selection;

  if (selection.length === 1) {
    const node = selection[0];
    const validTypes = [
      "VECTOR",
      "BOOLEAN_OPERATION",
      "STAR",
      "POLYGON",
      "ELLIPSE",
      "RECTANGLE",
    ];

    if (validTypes.indexOf(node.type) !== -1 && node.absoluteBoundingBox) {
      figma.ui.postMessage({
        type: "selection-info",
        name: node.name,
        shapeType: node.type,
        height: Math.round(node.absoluteBoundingBox.height),
        width: Math.round(node.absoluteBoundingBox.width),
      });
      return;
    }
  }

  figma.ui.postMessage({
    type: "no-selection",
    count: selection.length,
  });
}

// Initial selection dispatch on plugin start
sendCurrentSelection();

// Handle selection changes in Figma canvas
figma.on("selectionchange", sendCurrentSelection);

