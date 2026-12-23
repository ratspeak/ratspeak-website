// Direct Canvas 2D renderer for the shareable 1600x900 Ratspeak 2026 Year in Review card.
// Zero network calls, zero external image fetches, zero user input rendered.

import { CARD_DATA } from './year-in-review-core.js';

export const CARD_WIDTH = 1600;
export const CARD_HEIGHT = 900;
const LOGICAL_W = 1200;
const LOGICAL_H = 675;

const MONO_STACK = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

// Embedded vector paths from /assets/ratspeak-mark.svg (viewBox 243 243 282 282)
const RATSPEAK_MARK_PATHS = [
  'M327.968170,501.158813 C314.612823,508.030457 301.568787,514.718689 288.564667,521.483704 C283.906769,523.906799 279.202484,524.608093 275.045868,520.980713 C271.050140,517.493652 271.258057,512.871216 272.630554,508.048492 C275.226746,498.926086 277.457489,489.699310 280.078735,480.584534 C281.032684,477.267426 280.404602,475.510132 277.138275,473.917603 C255.839752,463.533234 245.614563,446.289917 245.664932,422.656921 C245.753387,381.157562 245.548752,339.657227 245.748459,298.158630 C245.856934,275.621063 256.634552,259.571350 276.933105,249.976730 C283.680115,246.787582 291.072327,246.010666 298.402832,245.996140 C355.735321,245.882507 413.068329,245.826920 470.400726,245.953217 C495.215057,246.007874 516.635620,265.694244 519.515930,290.025574 C520.601440,299.195160 520.117065,308.321594 520.208130,317.464325 C520.367493,333.462463 520.288940,349.463715 520.204651,365.463074 C520.173462,371.381287 518.885925,372.034637 513.767273,369.133392 C498.898499,360.705811 498.908051,360.705780 498.895477,343.646637 C498.884583,328.813538 498.917877,313.979889 498.806915,299.147430 C498.661743,279.741821 486.175995,267.275574 466.771118,267.263916 C410.938477,267.230347 355.105713,267.234070 299.273132,267.318817 C279.539673,267.348785 267.321625,279.364319 267.234802,299.048218 C267.051025,340.713257 267.036682,382.379395 267.091003,424.044922 C267.113922,441.620758 277.671661,453.848572 295.433075,456.579468 C310.833984,458.947418 307.835663,458.978485 304.513245,471.318420 C303.301056,475.820587 302.049133,480.312103 300.827454,484.811737 C300.352844,486.559753 299.660675,488.316254 300.922791,490.332825 C304.477539,490.202850 307.243988,487.866058 310.306793,486.457275 C314.992493,484.302002 319.612335,481.945374 324.042511,479.308594 C328.778992,476.489532 333.171173,476.591064 338.227417,478.730042 C355.379700,485.986206 373.439697,488.836792 391.953949,487.719757 C430.976227,485.365417 461.990295,468.126495 484.598419,436.222687 C489.789673,428.896973 493.712006,420.739441 496.427124,412.077515 C497.173920,409.695099 496.943207,408.002960 494.736664,406.520660 C489.598328,403.068848 487.334564,398.047638 487.697083,391.962555 C487.911255,388.368195 486.577209,386.133850 483.493866,384.241180 C461.578094,370.788574 438.601746,360.130676 412.766998,356.866028 C403.647125,355.713593 394.491638,355.670685 385.352783,356.729248 C376.092834,357.801788 372.642639,358.017365 369.743683,347.737213 C368.119751,341.978455 365.708679,336.467560 362.237030,331.471436 C356.277893,322.895477 346.678650,319.018188 337.450958,321.631073 C328.924500,324.045410 321.828003,333.468597 321.315216,343.136169 C320.632874,356.000641 327.026306,371.922455 346.664215,374.878113 C350.070923,375.390869 352.587311,376.980225 353.164948,380.743591 C353.696350,384.205414 352.023376,386.530762 349.328644,388.251556 C347.399170,389.483704 345.130554,389.393860 343.003998,389.008881 C325.701508,385.876862 313.839172,376.012024 308.730072,359.239349 C303.682312,342.667816 306.623260,327.487061 319.940338,315.423248 C336.414337,300.499634 361.240723,303.856476 373.402649,322.510590 C376.135284,326.701935 378.695312,331.062408 380.191284,335.834625 C381.411041,339.725739 383.562256,341.029144 387.539886,340.768951 C406.495819,339.528900 425.148529,341.259247 443.288330,347.180908 C469.205597,355.641449 492.633240,368.823700 514.465332,384.974976 C521.504395,390.182495 521.016174,397.617035 519.753296,405.007080 C515.097656,432.250000 501.282715,454.401276 481.015900,472.623566 C460.482239,491.085724 436.542145,502.917938 409.196136,507.517273 C385.769257,511.457428 362.774963,509.704773 340.176849,502.297943 C336.390533,501.056946 332.583923,498.310944 327.968170,501.158813 z',
  'M414.192688,335.384125 C405.752502,335.933838 397.647217,334.864838 389.538544,335.841949 C386.999908,336.147858 385.783569,334.056091 384.801819,332.068085 C380.734650,323.832214 376.210083,315.948059 368.774628,310.165710 C366.479370,308.380737 367.227142,307.004120 369.431213,305.623901 C379.533966,299.297333 389.616943,299.216583 399.186523,306.485565 C408.523376,313.577728 414.075836,323.092621 414.192688,335.384125 z',
  'M417.092285,390.209412 C410.664825,388.775787 407.339386,384.601837 408.099579,379.437195 C408.811401,374.601044 413.308868,370.908020 418.309540,371.053436 C423.116180,371.193207 426.941650,375.015869 427.266174,380.003448 C427.630859,385.607910 424.177490,389.218689 417.092285,390.209412 z',
  'M430.829620,418.712555 C429.468231,419.233032 428.588959,420.254486 427.026154,419.591888 C426.810333,417.599304 428.520233,416.826111 429.772278,416.066620 C441.624939,408.876678 453.852112,402.563873 467.791992,400.418243 C469.449615,400.163086 471.076508,399.823425 472.692566,400.525970 C474.423706,401.278534 475.233917,402.656433 475.093933,404.493347 C474.921997,406.748901 473.272125,407.602539 471.339203,407.794617 C465.711426,408.353851 460.116180,409.053802 454.587433,410.298187 C446.442780,412.131348 438.565125,414.683960 430.829620,418.712555 z',
  'M448.634430,432.622101 C455.166016,424.816742 461.543457,417.301025 470.213623,412.353058 C473.172333,410.664520 477.325500,407.477448 479.700378,412.176666 C482.088440,416.901886 476.907593,417.667999 473.973694,418.989105 C464.900238,423.074677 457.385437,429.349976 449.847137,435.628479 C448.674011,436.605560 447.946289,438.424225 445.793304,438.039856 C445.617737,435.721130 447.392334,434.492981 448.634430,432.622101 z',
];

export async function ensureCardFonts() {
  if (!document.fonts?.load) return;
  const loads = Promise.allSettled([
    document.fonts.load('400 120px Anton'),
    document.fonts.load('400 24px "DM Sans"'),
    document.fonts.load('700 28px "DM Sans"'),
  ]);
  const timeout = new Promise((resolve) => setTimeout(resolve, 2000));
  await Promise.race([loads.then(() => document.fonts.ready), timeout]);
}

function drawFourPointStar(ctx, cx, cy, r, fill) {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx, cy, cx + r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy + r);
  ctx.quadraticCurveTo(cx, cy, cx - r, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy - r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawCrosshair(ctx, x, y, arm, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x - arm, y);
  ctx.lineTo(x + arm, y);
  ctx.moveTo(x, y - arm);
  ctx.lineTo(x, y + arm);
  ctx.stroke();
  ctx.restore();
}

function drawAsterisk(ctx, cx, cy, r, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 4;
    const dx = Math.cos(angle) * r;
    const dy = Math.sin(angle) * r;
    ctx.beginPath();
    ctx.moveTo(cx - dx, cy - dy);
    ctx.lineTo(cx + dx, cy + dy);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBrandMark(ctx, x, y, size, fill) {
  ctx.save();
  ctx.translate(x, y);
  const s = size / 282;
  ctx.scale(s, s);
  ctx.translate(-243, -243);
  ctx.fillStyle = fill;
  for (const d of RATSPEAK_MARK_PATHS) {
    ctx.fill(new Path2D(d));
  }
  ctx.restore();
}

function buildSerratedReceiptPath(ctx, w, h, teethCount, toothDepth) {
  const step = w / teethCount;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, h);
  for (let i = teethCount - 1; i >= 0; i--) {
    const xRight = (i + 1) * step;
    const xMid = i * step + step * 0.5;
    const xLeft = i * step;
    ctx.lineTo(xRight - step * 0.01, h);
    ctx.lineTo(xMid, h + toothDepth);
    ctx.lineTo(xLeft, h);
  }
  ctx.closePath();
}

// Draws the upgraded editorial Archivist Rat wearing shades perched flush on the receipt top lip
// (local 220x140 coords, ledge at y=112).
function drawChillRat(ctx, x, y, width) {
  const scale = width / 220;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  const ink = '#15204a';
  const fur = '#f1f5ff';
  const shade = '#d5e0ff';
  const earInner = '#a9b8ff';
  const tailFill = '#b8c6ff';
  const nose = '#1838ed';
  const yellow = '#edff9c';

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Tapered graceful S-curved tail curling up into the open sky
  const tailPath = new Path2D(
    'M144 108 C166 106 186 98 197 82 C205 70 201 56 190 54 C182 52 178 58 182 63 C184 65 188 63 189 60 C193 62 195 70 189 79 C179 92 162 98 144 100 Z',
  );
  ctx.fillStyle = tailFill;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.2;
  ctx.fill(tailPath);
  ctx.stroke(tailPath);

  // Back ear (right, organic cupped teardrop)
  const backEarOuter = new Path2D('M114 48 C115 28 131 20 144 27 C154 33 156 50 146 61 C140 67 131 68 125 65');
  const backEarInner = new Path2D('M121 47 C122 34 133 29 141 34 C147 38 147 49 140 56 C136 60 130 60 126 58 Z');
  ctx.fillStyle = fur;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.6;
  ctx.fill(backEarOuter);
  ctx.stroke(backEarOuter);
  ctx.fillStyle = earInner;
  ctx.fill(backEarInner);

  // Unified head + snout + hunched shoulder silhouette resting flush on y=112
  const bodyFill = new Path2D(
    'M56 112 C56 104 59 98 63 94 C49 94 37 90 31 85 C27 81 28 76 34 73 C45 67 57 57 72 49 C86 42 103 42 117 48 C135 55 149 71 151 94 C152 101 152 107 151 112 Z',
  );
  const bodyShade = new Path2D(
    'M58 112 C59 104 63 98 68 95 C80 96 95 95 107 88 C117 82 126 84 134 92 C140 98 144 105 144 112 Z',
  );
  const bodyOutline = new Path2D(
    'M56 112 C56 104 59 98 63 94 C49 94 37 90 31 85 C27 81 28 76 34 73 C45 67 57 57 72 49 C86 42 103 42 117 48 C135 55 149 71 151 94 C152 101 152 107 151 112',
  );
  ctx.fillStyle = fur;
  ctx.fill(bodyFill);
  ctx.fillStyle = shade;
  ctx.fill(bodyShade);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.6;
  ctx.stroke(bodyOutline);

  // Subtle jaw hint
  ctx.save();
  ctx.globalAlpha = 0.68;
  ctx.lineWidth = 2;
  ctx.stroke(new Path2D('M63 94 C73 94 84 91 93 85'));
  ctx.restore();

  // Front ear (left, open fur join + inner tragus fold)
  const frontEarOuter = new Path2D('M90 52 C85 32 97 19 112 22 C126 25 132 41 124 55 C120 62 112 65 104 64');
  const frontEarInner = new Path2D('M96 50 C93 36 102 28 112 30 C120 32 123 43 118 52 C114 57 107 58 102 56 Z');
  ctx.fillStyle = fur;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.6;
  ctx.fill(frontEarOuter);
  ctx.stroke(frontEarOuter);
  ctx.fillStyle = earInner;
  ctx.fill(frontEarInner);
  ctx.lineWidth = 2;
  ctx.stroke(new Path2D('M98 54 C102 52 106 53 108 57'));

  // Nose with crisp specular speck
  ctx.fillStyle = nose;
  ctx.beginPath();
  ctx.ellipse(30.5, 77.2, 4.6, 3.5, (-14 * Math.PI) / 180, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.beginPath();
  ctx.arc(29.3, 76.1, 1.1, 0, Math.PI * 2);
  ctx.fill();

  // Knowing smirk
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.75;
  ctx.stroke(new Path2D('M40 87.5 C44 89.2 48.5 89 52 87.2'));

  // Whiskers sprouting cleanly from whisker pad below/behind nose
  ctx.strokeStyle = 'rgba(201, 210, 255, 0.88)';
  ctx.lineWidth = 1.6;
  ctx.stroke(new Path2D('M41 81.5 Q24 79 11 81.5 M42.5 84.8 Q25 85.5 10 90.5 M44.5 87.8 Q29 91 17 97.5'));

  // Sleek profile sunglasses (near lens + temple arm + subtle far-edge rim peek)
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = 2.5;
  ctx.stroke(new Path2D('M79 62.5 L99 57'));
  ctx.fill(new Path2D('M55.5 62.5 C53 62.8 52.5 69.5 55.5 70.5 L59 69.8 L58.5 62.2 Z'));
  ctx.save();
  ctx.translate(69.7, 66);
  ctx.rotate((-3 * Math.PI) / 180);
  ctx.beginPath();
  ctx.roundRect(-10.75, -6.6, 21.5, 13.2, 3.2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = yellow;
  ctx.lineWidth = 2.4;
  ctx.stroke(new Path2D('M64.2 69.2 L72 61.8'));
  ctx.save();
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 1.6;
  ctx.stroke(new Path2D('M71.8 69.4 L76.2 65.2'));
  ctx.restore();

  // Soft contact shadow directly under paws on yellow paper
  ctx.fillStyle = 'rgba(21, 32, 74, 0.16)';
  ctx.beginPath();
  ctx.ellipse(70, 117.5, 13, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(112, 117.5, 13.5, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Articulated 3-finger gripping paws curled organically over the receipt lip
  const leftPaw = new Path2D(
    'M58 112.5 C58 107.5 63.5 105.5 70 105.5 C76.5 105.5 81.5 107.8 81.5 112.5 C81.5 115.6 79 117.2 76.5 116.5 C75.2 117.8 71.8 118 70 116.8 C68.2 118 64.8 117.8 63.5 116.5 C60.8 117.2 58 115.6 58 112.5 Z',
  );
  const rightPaw = new Path2D(
    'M100 112.5 C100 107.5 105.5 105.5 112 105.5 C118.5 105.5 123.5 107.8 123.5 112.5 C123.5 115.6 121 117.2 118.5 116.5 C117.2 117.8 113.8 118 112 116.8 C110.2 118 106.8 117.8 105.5 116.5 C102.8 117.2 100 115.6 100 112.5 Z',
  );
  ctx.fillStyle = fur;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.4;
  ctx.fill(leftPaw);
  ctx.stroke(leftPaw);
  ctx.fill(rightPaw);
  ctx.stroke(rightPaw);

  ctx.lineWidth = 1.5;
  ctx.stroke(new Path2D('M64.2 111.5 L63.8 116.2 M70 111.5 L70 116.6 M75.8 111.5 L76.2 116.2'));
  ctx.stroke(new Path2D('M106.2 111.5 L105.8 116.2 M112 111.5 L112 116.6 M117.8 111.5 L118.2 116.2'));

  ctx.restore();
}

export function drawYearInReviewCard(canvas) {
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(CARD_WIDTH / LOGICAL_W, CARD_HEIGHT / LOGICAL_H);

  // 1. Deep cobalt atmospheric sky
  const sky = ctx.createLinearGradient(0, 0, LOGICAL_W, LOGICAL_H);
  sky.addColorStop(0, '#081048');
  sky.addColorStop(0.45, '#10208c');
  sky.addColorStop(0.82, '#1838ed');
  sky.addColorStop(1, '#0b1660');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

  // Radial bloom behind right receipt
  const bloom = ctx.createRadialGradient(860, 330, 10, 860, 330, 500);
  bloom.addColorStop(0, 'rgba(56, 98, 255, 0.52)');
  bloom.addColorStop(0.52, 'rgba(16, 32, 140, 0.16)');
  bloom.addColorStop(1, 'rgba(8, 16, 72, 0)');
  ctx.fillStyle = bloom;
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

  // Subtle corner vignette
  const vig = ctx.createRadialGradient(600, 338, 280, 600, 338, 760);
  vig.addColorStop(0, 'rgba(5, 8, 30, 0)');
  vig.addColorStop(1, 'rgba(5, 8, 30, 0.34)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

  // 2. Concentric orbital mesh rings
  const orbX = 870;
  const orbY = 342;
  const rings = [
    { r: 165, dash: [] },
    { r: 275, dash: [5, 9] },
    { r: 400, dash: [] },
    { r: 545, dash: [4, 10] },
  ];
  ctx.save();
  ctx.strokeStyle = 'rgba(238, 242, 255, 0.16)';
  ctx.lineWidth = 1.1;
  for (const ring of rings) {
    ctx.setLineDash(ring.dash);
    ctx.beginPath();
    ctx.arc(orbX, orbY, ring.r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Four-point diamond stars (matching og-zen.png) — placed cleanly in open sky
  drawFourPointStar(ctx, 574, 118, 12, '#edff9c');
  drawFourPointStar(ctx, 1154, 76, 8.5, '#edff9c');
  drawFourPointStar(ctx, 520, 560, 9.5, '#edff9c');
  drawFourPointStar(ctx, 1144, 574, 10.5, '#edff9c');

  // Subtle flat carrier wave across bottom
  ctx.save();
  ctx.strokeStyle = 'rgba(238, 242, 255, 0.11)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(20, 634);
  ctx.lineTo(1180, 634);
  ctx.stroke();
  ctx.restore();

  // Outer registration border + corner crosshairs
  ctx.save();
  ctx.strokeStyle = 'rgba(238, 242, 255, 0.16)';
  ctx.lineWidth = 1;
  ctx.strokeRect(20, 20, LOGICAL_W - 40, LOGICAL_H - 40);
  ctx.restore();
  drawCrosshair(ctx, 20, 20, 6, 'rgba(238, 242, 255, 0.42)');
  drawCrosshair(ctx, LOGICAL_W - 20, 20, 6, 'rgba(238, 242, 255, 0.42)');
  drawCrosshair(ctx, 20, LOGICAL_H - 20, 6, 'rgba(238, 242, 255, 0.42)');
  drawCrosshair(ctx, LOGICAL_W - 20, LOGICAL_H - 20, 6, 'rgba(238, 242, 255, 0.42)');

  // 3. Left poster column
  drawBrandMark(ctx, 58, 50, 38, '#eef2ff');
  ctx.fillStyle = '#eef2ff';
  ctx.font = '700 28px "DM Sans", system-ui, sans-serif';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(CARD_DATA.brand, 106, 78);
  const brandW = ctx.measureText(CARD_DATA.brand).width;

  // Vertical separator + edition label with generous breathing room
  const sepX = Math.round(106 + brandW + 18);
  ctx.fillStyle = 'rgba(238, 242, 255, 0.30)';
  ctx.fillRect(sepX, 58, 1.4, 22);
  ctx.fillStyle = '#edff9c';
  ctx.font = `700 13px ${MONO_STACK}`;
  ctx.fillText(CARD_DATA.edition, sepX + 18, 74);

  // Monumental Anton display headline
  const drawHardShadowText = (text, x, y, font, fill, dx, dy) => {
    ctx.font = font;
    ctx.fillStyle = '#070f55';
    ctx.fillText(text, x + dx, y + dy);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  };

  drawHardShadowText(CARD_DATA.year, 54, 256, '400 150px Anton, Impact, sans-serif', '#edff9c', 6, 6);
  drawHardShadowText(CARD_DATA.titleLines[0], 54, 356, '400 94px Anton, Impact, sans-serif', '#eef2ff', 5, 5);
  drawHardShadowText(CARD_DATA.titleLines[1], 54, 444, '400 94px Anton, Impact, sans-serif', '#eef2ff', 5, 5);

  // Editorial sub-copy
  ctx.fillStyle = '#eef2ff';
  ctx.font = '700 22px "DM Sans", system-ui, sans-serif';
  ctx.fillText(CARD_DATA.sublinePrimary, 58, 500);
  ctx.fillStyle = '#c9d2ff';
  ctx.font = '400 18.5px "DM Sans", system-ui, sans-serif';
  ctx.fillText(CARD_DATA.sublineSecondary, 58, 531);

  // Dashed left-column footer divider
  ctx.save();
  ctx.strokeStyle = 'rgba(238, 242, 255, 0.28)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.moveTo(58, 574);
  ctx.lineTo(590, 574);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#edff9c';
  ctx.font = `700 16px ${MONO_STACK}`;
  ctx.fillText(CARD_DATA.footRight, 58, 610);

  ctx.save();
  ctx.fillStyle = '#c9d2ff';
  ctx.font = `700 13px ${MONO_STACK}`;
  ctx.textAlign = 'right';
  ctx.fillText('0 BYTES COLLECTED', 590, 610);
  ctx.restore();

  // 4. Right Tilted Ticket-Yellow Serrated Receipt
  const rcW = 432;
  const rcH = 496;
  const rcCenterX = 898;
  const rcCenterY = 352;
  const tiltRad = (2.2 * Math.PI) / 180;

  ctx.save();
  ctx.translate(rcCenterX, rcCenterY);
  ctx.rotate(tiltRad);
  ctx.translate(-rcW / 2, -rcH / 2);

  // Hard offset shadow
  ctx.save();
  ctx.translate(14, 18);
  buildSerratedReceiptPath(ctx, rcW, rcH, 28, 10);
  ctx.fillStyle = '#070f55';
  ctx.fill();
  ctx.restore();

  // Ticket-yellow receipt body
  buildSerratedReceiptPath(ctx, rcW, rcH, 28, 10);
  ctx.fillStyle = '#edff9c';
  ctx.fill();

  const ink = '#15204a';
  const mutedInk = '#3d4a8a';
  const padX = 30;
  const innerW = rcW - padX * 2;

  // Receipt header
  ctx.fillStyle = ink;
  ctx.font = '700 22px "DM Sans", system-ui, sans-serif';
  ctx.fillText(CARD_DATA.brand, padX, 42);
  drawAsterisk(ctx, rcW - padX - 11, 34, 9.5, ink);

  // Top dashed rule
  ctx.save();
  ctx.strokeStyle = 'rgba(21, 32, 74, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(padX, 60);
  ctx.lineTo(rcW - padX, 60);
  ctx.stroke();
  ctx.restore();

  // Subtitle kicker
  ctx.fillStyle = mutedInk;
  ctx.font = `700 13px ${MONO_STACK}`;
  ctx.fillText('2026 YEAR IN REVIEW', padX, 88);

  // Counter-tilted ink-bordered verdict stamp
  ctx.save();
  ctx.translate(rcW / 2, 144);
  ctx.rotate((-2.6 * Math.PI) / 180);
  ctx.font = '400 50px Anton, Impact, sans-serif';
  if ('letterSpacing' in ctx) ctx.letterSpacing = '2.5px';
  const stampTextW = ctx.measureText(CARD_DATA.stamp).width;
  const stampW = Math.min(innerW + 8, Math.max(256, Math.round(stampTextW + 76)));
  const stampH = 70;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.4;
  ctx.strokeRect(-stampW / 2, -stampH / 2, stampW, stampH);
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(CARD_DATA.stamp, 0, 3);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  ctx.restore();

  // 4 Crisp dotted-leader metric rows (large & legible at 340px X feed width)
  ctx.textBaseline = 'alphabetic';
  let rowY = 228;
  const rowPitch = 39;
  for (const row of CARD_DATA.rows) {
    ctx.font = '700 16.5px "DM Sans", system-ui, sans-serif';
    ctx.fillStyle = ink;
    ctx.textAlign = 'left';
    ctx.fillText(row.key, padX, rowY);
    const keyW = ctx.measureText(row.key).width;

    ctx.font = `700 16px ${MONO_STACK}`;
    ctx.textAlign = 'right';
    ctx.fillText(row.value, rcW - padX, rowY);
    const valW = ctx.measureText(row.value).width;

    // Dotted leader between label and value
    const leadStart = padX + keyW + 10;
    const leadEnd = rcW - padX - valW - 10;
    if (leadEnd > leadStart + 8) {
      ctx.save();
      ctx.strokeStyle = 'rgba(21, 32, 74, 0.42)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.moveTo(leadStart, rowY - 3);
      ctx.lineTo(leadEnd, rowY - 3);
      ctx.stroke();
      ctx.restore();
    }
    rowY += rowPitch;
  }

  // Bottom dashed rule
  const totalRuleY = 376;
  ctx.save();
  ctx.strokeStyle = 'rgba(21, 32, 74, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(padX, totalRuleY);
  ctx.lineTo(rcW - padX, totalRuleY);
  ctx.stroke();
  ctx.restore();

  // Total row with matching dotted leader
  const totalY = 410;
  ctx.font = '700 18px "DM Sans", system-ui, sans-serif';
  ctx.fillStyle = ink;
  ctx.textAlign = 'left';
  ctx.fillText(CARD_DATA.totalKey, padX, totalY);
  const totalKeyW = ctx.measureText(CARD_DATA.totalKey).width;

  ctx.font = `700 18px ${MONO_STACK}`;
  ctx.textAlign = 'right';
  ctx.fillText(CARD_DATA.totalValue, rcW - padX, totalY);
  const totalValW = ctx.measureText(CARD_DATA.totalValue).width;

  const totalLeadStart = padX + totalKeyW + 10;
  const totalLeadEnd = rcW - padX - totalValW - 10;
  if (totalLeadEnd > totalLeadStart + 8) {
    ctx.save();
    ctx.strokeStyle = 'rgba(21, 32, 74, 0.42)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(totalLeadStart, totalY - 3);
    ctx.lineTo(totalLeadEnd, totalY - 3);
    ctx.stroke();
    ctx.restore();
  }

  // Crisp barcode motif
  const barY = 428;
  const barH = 34;
  const pattern = [3, 2, 1, 3, 4, 2, 2, 1, 3, 2, 1, 4, 2, 3, 1, 2, 4, 2, 1, 3, 2, 2, 3, 1, 2, 4, 1, 3, 2, 2, 3, 2, 1, 3, 4, 2, 1, 2, 3];
  let totalPattern = 0;
  for (const u of pattern) totalPattern += u;
  const unitW = 286 / totalPattern;
  let bx = (rcW - 286) / 2;
  ctx.fillStyle = ink;
  for (let i = 0; i < pattern.length; i++) {
    const bw = pattern[i] * unitW;
    if (i % 2 === 0) ctx.fillRect(bx, barY, Math.max(1.2, bw), barH);
    bx += bw;
  }

  // Centered receipt footer (no duplicate URL — left poster footer owns ratspeak.org/2026)
  ctx.fillStyle = mutedInk;
  ctx.font = `700 12.5px ${MONO_STACK}`;
  ctx.textAlign = 'center';
  ctx.fillText(CARD_DATA.footLeft, rcW / 2, 484);

  // Perched Chill Rat wearing shades gripping flush along the receipt's tilted top lip!
  drawChillRat(ctx, 250, -81.45, 160);

  ctx.restore();
  ctx.restore();
}

export async function renderCardBlob() {
  await ensureCardFonts();
  const canvas = document.createElement('canvas');
  drawYearInReviewCard(canvas);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas PNG export returned null'));
      },
      'image/png',
    );
  });
}
