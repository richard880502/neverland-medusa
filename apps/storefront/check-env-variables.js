const c = require("ansi-colors");

const requiredEnvs = [
  {
    key: "NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY",
    // TODO: we need a good doc to point this to
    description:
      "Learn how to create a publishable key: https://docs.medusajs.com/v2/resources/storefront-development/publishable-api-keys",
  },
];

function checkBaseUrl() {
  const base = (process.env.NEXT_PUBLIC_BASE_URL || "").trim();
  const problem = !base
    ? "NEXT_PUBLIC_BASE_URL is not set"
    : !/^https:\/\//i.test(base)
      ? `NEXT_PUBLIC_BASE_URL (${base}) is not https`
      : null;
  const isProdBuild =
    process.env.NODE_ENV === "production" ||
    process.env.NEXT_PHASE === "phase-production-build";
  if (!problem || !isProdBuild) return;
  const message = `${problem}: canonical URLs, sitemap, robots and JSON-LD will be wrong. Set it to the public https origin (e.g. https://neverland-shop.com).`;
  if (process.env.STRICT_BASE_URL === "1") {
    console.error(c.red.bold("\n🚫 " + message + "\n"));
    process.exit(1);
  }
  console.warn(c.yellow.bold("\n⚠️  " + message + " (set STRICT_BASE_URL=1 to fail the build)\n"));
}

function checkEnvVariables() {
  checkBaseUrl();
  const missingEnvs = requiredEnvs.filter(function (env) {
    c;
    return !process.env[env.key];
  });

  if (missingEnvs.length > 0) {
    console.error(
      c.red.bold("\n🚫 Error: Missing required environment variables\n")
    );

    missingEnvs.forEach(function (env) {
      console.error(c.yellow(`  ${c.bold(env.key)}`));
      if (env.description) {
        console.error(c.dim(`    ${env.description}\n`));
      }
    });

    console.error(
      c.yellow(
        "\nPlease set these variables in your .env file or environment before starting the application.\n"
      )
    );

    process.exit(1);
  }
}

module.exports = checkEnvVariables;
