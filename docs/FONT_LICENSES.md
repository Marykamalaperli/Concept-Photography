# Concept Photography typography

NOHEMI™ is designed by Rajesh Rajput. The requested release uses the designer’s authentic WOFF2 files or official 100–900 variable build. The designer’s distribution page could not be opened from the build environment. The original files and accompanying license are needed to verify commercial website use, local hosting, PDF embedding and public repository redistribution. [Designer’s NOHEMI page](https://rajputrajesh-448.gumroad.com/l/NOHEMI9)

The blue branch centralizes the existing font assignments in `public/access.css`. `--font-access` supplies the launcher, sign-in and offline copy. `--font-workspace` supplies the authenticated interface and report text. `--font-display` supplies headings and metrics. The verified configuration still uses the existing system, Inter and Manrope fonts for their original roles.

Once the official files and license are available, configure the fonts at the shared entry point and inspect representative controls and print content in DevTools. Use `document.fonts` to confirm registration and loading. Use the browser’s platform font inspection to confirm actual glyph rendering, including Indian currency and the declared 100–900 weight range. The licensed deployment must also account for offline delivery and PDF embedding. When redistribution permission applies only to private deployments, keep the files in deployment storage and use the approved local serving path.

The installed Inter and Manrope fallback packages include their respective license files from the original package distribution. The public build copies those licenses with its licensed assets. [Dependency and cost audit](ZERO_COST_AUDIT.md)
