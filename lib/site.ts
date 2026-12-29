const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const SITE_URL = process.env.SITE_URL ?? (vercelHost ? `https://${vercelHost}` : "http://localhost:3000");

const DATE = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
export const formatDate = (iso: string) => DATE.format(new Date(iso));
export const formatNumber = (n: number) => n.toLocaleString("en-US");
