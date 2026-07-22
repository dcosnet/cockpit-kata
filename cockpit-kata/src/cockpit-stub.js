/**
 * Cockpit.js stub for development builds.
 *
 * In a real Cockpit deployment, cockpit.js is provided globally by
 * cockpit-bridge at /usr/share/cockpit/cockpit.js. This stub provides
 * enough functionality for local development and testing.
 */

const cockpit = {
  spawn: (command, options) => {
    const output = JSON.stringify({ command, options });
    return Promise.resolve(output);
  },
  file: (path, options) => ({
    read: () => Promise.resolve(null),
    replace: () => Promise.resolve(),
    modify: () => Promise.resolve(),
    watch: () => {},
    close: () => {},
  }),
  http: (options) => ({
    get: (path) => Promise.resolve(""),
    post: (path, body) => Promise.resolve(""),
  }),
  user: () => ({
    id: 0,
    name: "root",
    full_name: "Root",
    groups: ["root", "wheel"],
    home: "/root",
    shell: "/bin/bash",
  }),
};

module.exports = cockpit;
