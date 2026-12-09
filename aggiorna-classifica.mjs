import { chromium } from "playwright";

const URL_PAGINA = "https://www.tuttocampo.it/Liguria/Promozione/GironeA/Risultati";
const WORKER_SYNC_URL = process.env.WORKER_SYNC_URL;

if (!WORKER_SYNC_URL) {
  throw new Error("Manca WORKER_SYNC_URL nei Secrets di GitHub");
}

const browser = await chromium.launch({ headless: true });

try {
  const page = await browser.newPage({
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    locale: "it-IT",
  });

  await page.goto(URL_PAGINA, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector("table.table_ranking", { timeout: 30000 });

  const tableHtml = await page.locator("table.table_ranking").first().evaluate((el) => el.outerHTML);

  const res = await fetch(WORKER_SYNC_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ html: tableHtml }),
  });

  const data = await res.json();
  console.log("Risposta Worker:", JSON.stringify(data));

  if (!res.ok || !data.ok) {
    throw new Error(`Errore salvataggio classifica: ${JSON.stringify(data)}`);
  }
} finally {
  await browser.close();
}
