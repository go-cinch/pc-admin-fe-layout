import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import svgr from "vite-plugin-svgr";

function directIconImports(): Plugin {
  const barrelPath = fileURLToPath(
    new URL("./src/icons/index.ts", import.meta.url),
  );
  let iconMap: Map<string, string> | null = null;

  const readIconMap = (): Map<string, string> => {
    if (iconMap) return iconMap;
    const source = readFileSync(barrelPath, "utf8");
    const map = new Map<string, string>();
    const pattern =
      /(?:import|export)\s+\{\s*ReactComponent\s+as\s+(\w+)\s*\}\s+from\s+["']\.\/([^"']+\.svg\?react)["']/g;
    for (const match of source.matchAll(pattern)) {
      map.set(match[1], `/src/icons/${match[2]}`);
    }
    iconMap = map;
    return map;
  };

  return {
    name: "tail-direct-icon-imports",
    apply: "serve",
    enforce: "pre",
    handleHotUpdate({ file }) {
      if (resolve(file) === barrelPath) iconMap = null;
    },
    transform(code, id) {
      const cleanId = id.split("?", 1)[0];
      if (!cleanId.endsWith(".ts") && !cleanId.endsWith(".tsx")) {
        return null;
      }
      if (resolve(cleanId) === barrelPath || !code.includes("@/icons")) {
        return null;
      }

      const map = readIconMap();
      let changed = false;
      const rewritten = code.replace(
        /\bimport\s*\{([^}]+)\}\s*from\s*["']@\/icons["']\s*;?/g,
        (statement, specifiers: string) => {
          const directLines: string[] = [];
          const fallbackSpecs: string[] = [];
          for (const raw of specifiers.split(",")) {
            const spec = raw.trim();
            if (!spec) continue;
            if (spec.startsWith("type ")) {
              fallbackSpecs.push(spec);
              continue;
            }
            const parts = spec.split(/\s+as\s+/);
            const imported = parts[0].trim();
            const local = (parts[1] ?? imported).trim();
            const target = map.get(imported);
            if (target) {
              directLines.push(
                `import { ReactComponent as ${local} } from "${target}";`,
              );
            } else {
              fallbackSpecs.push(spec);
            }
          }
          if (directLines.length === 0) return statement;
          changed = true;
          if (fallbackSpecs.length > 0) {
            directLines.push(
              `import { ${fallbackSpecs.join(", ")} } from "@/icons";`,
            );
          }
          return directLines.join("\n");
        },
      );

      return changed ? { code: rewritten, map: null } : null;
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const proxyTarget = env.AUTH_PROXY_TARGET;

  return {
    server: {
      allowedHosts: ["preview-local.go-cinch.top"],
      host: "0.0.0.0",
      port: Number(env.VITE_PORT || "[[scaffold .Computed.http_port scaffold]]"),
      proxy: proxyTarget
        ? {
            "/api/auth": {
              target: proxyTarget,
              changeOrigin: true,
              rewrite: (path) => path.replace(/^\/api\/auth/, ""),
            },
          }
        : undefined,
    },
    optimizeDeps: {
      include: [
        "react",
        "react-dom/client",
        "qrcode.react",
        "react-router",
        "i18next",
        "react-i18next",
        "react-helmet-async",
        "@floating-ui/react",
        "clsx",
        "tailwind-merge",
        "react-apexcharts",
        "apexcharts",
      ],
    },
    resolve: {
      dedupe: ["react", "react-dom"],
      alias: {
        "@": "/src",
      },
    },
    plugins: [
      directIconImports(),
      react(),
      svgr({
        svgrOptions: {
          icon: true,
          // This will transform your SVG to a React component
          exportType: "named",
          namedExport: "ReactComponent",
        },
      }),
    ],
    build: {
      rolldownOptions: {
        onwarn(warning, warn) {
          // Skip eval warnings from react-jvectormap
          if (
            warning.code === "EVAL" &&
            warning.id?.includes("@react-jvectormap")
          ) {
            return;
          }
          warn(warning);
        },
      },
    },
  };
});
