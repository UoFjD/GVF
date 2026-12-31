import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const RES_DIR = join(ROOT, 'android', 'app', 'src', 'main', 'res');
const ICON_SVG = join(ROOT, 'public', 'icon.svg');

if (!existsSync(RES_DIR)) {
  throw new Error(`Android res directory not found at ${RES_DIR}. Run "npx cap add android" first.`);
}

const ensureDir = (dir) => mkdirSync(dir, { recursive: true });
const removeIfExists = (p) => {
  if (existsSync(p)) rmSync(p, { force: true });
};

// 1. Adaptive icon background color (warm editorial charcoal matching app theme)
ensureDir(join(RES_DIR, 'values'));
writeFileSync(
  join(RES_DIR, 'values', 'ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#1E1D1B</color>
</resources>
`,
  'utf-8'
);

// 2. Crisp VectorDrawable foreground centered inside Android's 66dp adaptive safe zone (108dp viewport)
removeIfExists(join(RES_DIR, 'drawable-v24', 'ic_launcher_foreground.xml'));
ensureDir(join(RES_DIR, 'drawable'));
writeFileSync(
  join(RES_DIR, 'drawable', 'ic_launcher_foreground.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <group
        android:translateX="14.32"
        android:translateY="17.42"
        android:scaleX="0.62"
        android:scaleY="0.62">
        <path
            android:pathData="M32,34h26c11,0 18,6 18,16v48c-6,-6 -13,-9 -22,-9H32V34Z"
            android:strokeColor="#D9C6A5"
            android:strokeWidth="5.5"
            android:strokeLineJoin="round"
            android:strokeLineCap="round"
            android:fillColor="#00000000" />
        <path
            android:pathData="M96,34H70c-11,0 -18,6 -18,16v48c6,-6 13,-9 22,-9h22V34Z"
            android:strokeColor="#D9C6A5"
            android:strokeWidth="5.5"
            android:strokeLineJoin="round"
            android:strokeLineCap="round"
            android:fillColor="#00000000" />
        <path
            android:pathData="M64,20a4,4 0 1,0 0,8a4,4 0 1,0 0,-8z"
            android:fillColor="#D9C6A5" />
    </group>
</vector>
`,
  'utf-8'
);

// 3. Adaptive launcher icon XML (API 26+ & Android 13+ Material You monochrome)
ensureDir(join(RES_DIR, 'mipmap-anydpi-v26'));
const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`;
writeFileSync(join(RES_DIR, 'mipmap-anydpi-v26', 'ic_launcher.xml'), adaptiveXml, 'utf-8');
writeFileSync(join(RES_DIR, 'mipmap-anydpi-v26', 'ic_launcher_round.xml'), adaptiveXml, 'utf-8');

// 4. Replace Capacitor default splash PNGs with clean vector splash on charcoal
const splashDirs = [
  'drawable',
  'drawable-land-hdpi',
  'drawable-land-mdpi',
  'drawable-land-xhdpi',
  'drawable-land-xxhdpi',
  'drawable-land-xxxhdpi',
  'drawable-port-hdpi',
  'drawable-port-mdpi',
  'drawable-port-xhdpi',
  'drawable-port-xxhdpi',
  'drawable-port-xxxhdpi',
];
for (const dir of splashDirs) {
  removeIfExists(join(RES_DIR, dir, 'splash.png'));
}

writeFileSync(
  join(RES_DIR, 'drawable', 'splash.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item android:drawable="@color/ic_launcher_background" />
    <item
        android:width="144dp"
        android:height="144dp"
        android:gravity="center"
        android:drawable="@drawable/ic_launcher_foreground" />
</layer-list>
`,
  'utf-8'
);

// Update styles.xml so Android 12+ Theme.SplashScreen also uses our charcoal + book icon
writeFileSync(
  join(RES_DIR, 'values', 'styles.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="Theme.AppCompat.Light.DarkActionBar">
        <item name="colorPrimary">@color/colorPrimary</item>
        <item name="colorPrimaryDark">@color/colorPrimaryDark</item>
        <item name="colorAccent">@color/colorAccent</item>
    </style>

    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:background">@null</item>
    </style>

    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:background">@drawable/splash</item>
        <item name="windowSplashScreenBackground">@color/ic_launcher_background</item>
        <item name="windowSplashScreenAnimatedIcon">@drawable/ic_launcher_foreground</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
    </style>
</resources>
`,
  'utf-8'
);

// 5. Replace legacy mipmap PNGs (API 24-25 fallback) & remove unused Capacitor foreground PNGs
const mipmapBuckets = [
  ['mipmap-mdpi', 48],
  ['mipmap-hdpi', 72],
  ['mipmap-xhdpi', 96],
  ['mipmap-xxhdpi', 144],
  ['mipmap-xxxhdpi', 192],
];

let hasRsvg = false;
try {
  execFileSync('rsvg-convert', ['--version'], { stdio: 'ignore' });
  hasRsvg = true;
} catch {
  hasRsvg = false;
}

for (const [bucket, size] of mipmapBuckets) {
  const dir = join(RES_DIR, bucket);
  ensureDir(dir);
  removeIfExists(join(dir, 'ic_launcher_foreground.png'));

  if (hasRsvg) {
    const out = join(dir, 'ic_launcher.png');
    const outRound = join(dir, 'ic_launcher_round.png');
    execFileSync('rsvg-convert', ['-w', String(size), '-h', String(size), ICON_SVG, '-o', out]);
    execFileSync('rsvg-convert', ['-w', String(size), '-h', String(size), ICON_SVG, '-o', outRound]);
  } else {
    throw new Error('rsvg-convert is required to rasterize legacy Android mipmap launcher PNGs.');
  }
}

console.log('Applied GVF Android adaptive icon, monochrome icon, legacy mipmap PNGs, and splash screen.');
