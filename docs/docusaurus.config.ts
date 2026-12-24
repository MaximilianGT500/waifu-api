import { themes as prismThemes } from "prism-react-renderer";
import type { Config } from "@docusaurus/types";
import type * as Preset from "@docusaurus/preset-classic";
import type * as OpenApiPlugin from "docusaurus-plugin-openapi-docs";
import * as fs from "fs";
import * as path from "path";

function getApiMajorVersion(): string {
  try {
    const specPath = path.join(__dirname, "../openapi/WaifuApi.Web.json");
    const spec = JSON.parse(fs.readFileSync(specPath, "utf-8"));
    const version = spec.info?.version || "1.0.0";
    const major = version.split(".")[0];
    return `v${major}`;
  } catch {
    return "v1";
  }
}

const env = (key: string, fallback: string) => process.env[key] || fallback;

const appName = env("APP_NAME", "Waifu API");
const appTagline = env("APP_TAGLINE", "The API for your Waifu content.");
const frontendUrl = env("FRONTEND_URL", "http://localhost:8001").replace(/\/$/, "");
const githubUrl = env("GITHUB_URL", "https://github.com/MaximilianGT500/waifu-api");

const config: Config = {
  title: appName,
  tagline: appTagline,
  favicon: "img/favicon.png?v=20261024-logo-v2",

  url: env("DOCS_URL", "http://localhost:8002"),
  baseUrl: "/",

  customFields: {
    apiVersion: getApiMajorVersion(),
    apiBaseUrl: env("API_BASE_URL", "http://localhost:8000"),
    appName,
    frontendUrl,
    githubUrl,
  },

  onBrokenLinks: "warn",

  markdown: {
    hooks: {
      onBrokenMarkdownLinks: "warn",
    },
  },

  i18n: {
    defaultLocale: "en",
    locales: ["en"],
  },

  presets: [
    [
      "classic",
      {
        docs: {
          sidebarPath: "./sidebars.ts",
          docItemComponent: "@theme/ApiItem",
        },
        blog: false,
        theme: {
          customCss: "./src/css/custom.css",
        },
      } satisfies Preset.Options,
    ],
  ],

  plugins: [
    [
      "docusaurus-plugin-openapi-docs",
      {
        id: "api",
        docsPluginId: "classic",
        config: {
          waifuApi: {
            specPath: "../openapi/WaifuApi.Web.json",
            outputDir: "docs/api",
            sidebarOptions: {
              groupPathsBy: "tag",
            },
          },
        },
      },
    ],
    function nodePolyfillPlugin() {
      return {
        name: "node-polyfill-fallbacks",
        configureWebpack() {
          return {
            resolve: {
              fallback: {
                path: require.resolve("path-browserify"),
              },
            },
          };
        },
      };
    },
  ],

  themes: ["docusaurus-theme-openapi-docs"],

  headTags: [
    {
      tagName: "meta",
      attributes: {
        property: "og:image",
        content: "img/social-icon.png?v=20261024-logo-v2",
      },
    },
    {
      tagName: "meta",
      attributes: {
        name: "twitter:card",
        content: "summary",
      },
    },
    {
      tagName: "meta",
      attributes: {
        name: "twitter:image",
        content: "img/social-icon.png?v=20261024-logo-v2",
      },
    },
  ],

  themeConfig: {
    metadata: [
      {
        name: "description",
        content: appTagline,
      },
      {
        property: "og:description",
        content: appTagline,
      },
    ],
    colorMode: {
      defaultMode: "dark",
      respectPrefersColorScheme: true,
    },
    navbar: {
      title: appName,
      logo: {
        alt: `${appName} Logo`,
        src: "img/logo.png?v=20261024-logo-v2",
        width: 44,
        height: 44,
      },
      items: [
        {
          type: "docSidebar",
          sidebarId: "docs",
          position: "left",
          label: "Documentation",
        },
        {
          type: "docSidebar",
          sidebarId: "api",
          position: "left",
          label: "API Reference",
        },
        {
          to: "/docs/changelog",
          position: "left",
          label: "Changelog",
        },
        {
          href: frontendUrl,
          label: "Website",
          position: "right",
        },
        {
          href: githubUrl,
          position: "right",
          className: "header-github-link",
          "aria-label": "GitHub repository",
        },
      ],
    },
    footer: {
      style: "dark",
      links: [
        {
          title: "Documentation",
          items: [
            { label: "Introduction", to: "/docs/intro" },
            { label: "Getting Started", to: "/docs/getting-started" },
            { label: "API Reference", to: "/docs/category/api" },
            { label: "Changelog", to: "/docs/changelog" },
          ],
        },
        {
          title: "Links",
          items: [
            { label: "Website", href: frontendUrl },
            {
              label: "GitHub",
              href: githubUrl,
            },
            { label: "Support", href: `${frontendUrl}/contact/` },
          ],
        },
      ],
      copyright: `Copyright \u00a9 ${new Date().getFullYear()} ${appName}`,
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
      additionalLanguages: ["bash", "json", "python", "csharp"],
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
