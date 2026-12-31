import { context } from "esbuild";
const build = await context({
  entryPoints: ["app.jsx"],
  bundle: true,
  outfile: "dist/app.js",
  sourcemap: true,
});
await build.rebuild();
await build.watch();
await import("./server.js");
