// Native release identity. EAS supplies a real commit; local builds stamp the checkout.
const { execFileSync } = require("node:child_process");
function git(args) {
  try { return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); }
  catch { return ""; }
}
module.exports = ({ config }) => {
  const revision = process.env.EAS_BUILD_GIT_COMMIT_HASH || process.env.GITHUB_SHA || git(["rev-parse", "HEAD"]);
  const dirty = !process.env.EAS_BUILD_GIT_COMMIT_HASH && Boolean(git(["status", "--porcelain", "--untracked-files=no"]));
  return {
    ...config,
    extra: {
      ...config.extra,
      build: {
        commit: /^[0-9a-f]{7,64}$/i.test(revision) ? revision + (dirty ? " (modified checkout)" : "") : "unavailable",
        builtAt: new Date().toISOString()
      }
    }
  };
};
