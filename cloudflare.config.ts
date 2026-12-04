import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "quran",
		compatibilityDate: "2025-03-01",
		entrypoint: "src/worker.js",
		workersDev: true,
		observability: {
			enabled: true,
		},
		assets: {
			htmlHandling: "none",
			notFoundHandling: "none",
			runWorkerFirst: [
				"/",
				"/index.html",
				"/api/*",
				"/robots.txt",
				"/sitemap.xml",
				"/llms.txt",
				"/browse",
				"/browse/*",
				"/surah",
				"/surah/*",
				"/reciter",
				"/reciter/*",
				"/radio",
				"/radio/*",
			],
		},
		env: {
			SITE_URL: bindings.text("https://quran.athirquran.workers.dev"),
			ASSETS: bindings.assets(),
		},
	},
});
