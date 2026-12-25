const path = require("path");
const CopyPlugin = require("copy-webpack-plugin");
const MiniCssExtractPlugin = require("mini-css-extract-plugin");

// The application code lives in the project root's src/; this folder holds
// the Cockpit entry point, styles and build configuration. cockpit.js is
// not bundled: Cockpit serves it (../base1/cockpit.js in index.html) and it
// defines window.cockpit.
const APP_SRC = path.resolve(__dirname, "../src");

module.exports = {
  mode: "production",
  entry: {
    index: "./src/index.tsx",
  },
  output: {
    filename: "[name].js",
    path: path.resolve(__dirname, "dist"),
    clean: true,
  },
  resolve: {
    extensions: [".ts", ".tsx", ".js", ".jsx"],
    alias: {
      // Map @/ imports to the shared application source
      "@": APP_SRC,
    },
    // ../src has no node_modules of its own here; resolve packages from
    // this folder's install first.
    modules: [path.resolve(__dirname, "node_modules"), "node_modules"],
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        exclude: /node_modules/,
        use: {
          loader: "ts-loader",
          options: { onlyCompileBundledFiles: true },
        },
      },
      {
        test: /\.css$/,
        use: [
          MiniCssExtractPlugin.loader,
          "css-loader",
          "postcss-loader",
        ],
      },
    ],
  },
  plugins: [
    new MiniCssExtractPlugin({
      filename: "[name].css",
    }),
    new CopyPlugin({
      patterns: [
        { from: "manifest.json", to: "." },
        // Cockpit opens tools.index as index.html — without it the menu
        // entry led to a not-found page.
        { from: "src/index.html", to: "." },
        { from: "src/assets", to: "assets", noErrorOnMissing: true },
      ],
    }),
  ],
  // Cockpit packages must be self-contained — no code splitting
  optimization: {
    splitChunks: false,
    runtimeChunk: false,
  },
  // Source maps for debugging in Cockpit's dev tools
  devtool: "source-map",
  // One self-contained bundle served from the local Cockpit bridge
  performance: {
    maxAssetSize: 600 * 1024,
    maxEntrypointSize: 600 * 1024,
  },
};
