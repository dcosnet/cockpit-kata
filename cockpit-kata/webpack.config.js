const path = require("path");
const fs = require("fs");
const CopyPlugin = require("copy-webpack-plugin");
const MiniCssExtractPlugin = require("mini-css-extract-plugin");

// Resolve cockpit.js — in a real Cockpit build, this is provided by
// cockpit-bridge at runtime. For development, we use a stub.
const cockpitJsPath = fs.existsSync("/usr/share/cockpit/cockpit.js")
  ? "/usr/share/cockpit/cockpit.js"
  : path.resolve(__dirname, "src/cockpit-stub.js");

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
      // Map @/ imports to the src directory
      "@": path.resolve(__dirname, "src"),
    },
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        exclude: /node_modules/,
        use: "ts-loader",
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
  // Don't bundle cockpit.js — it's provided by Cockpit at runtime
  externals: {
    cockpit: "commonjs2 cockpit",
  },
};
