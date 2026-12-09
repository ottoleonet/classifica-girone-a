import { chromium } from "playwright";

const URL_RISULTATI = "https://www.tuttocampo.it/Liguria/Promozione/GironeA/Risultati";
const URL_CLASSIFICA = "https://www.tuttocampo.it/Liguria/Promozione/GironeA/Classifica";
const WORKER_SYNC_URL = process.env.WORKER_SYNC_URL;

if (!WORKER_SYNC_URL) {
  throw new Error("Manca WORKER_SYNC_URL nei Secrets di GitHub");
}

async function provaChiudiBanner(page) {
  const testiBottoni = [
    /accetta/i,
    /acconsento/i,
    /accetta tutto/i,
    /accept/i,
    /agree/i,
    /ok$/i,
  ];
  for (const regex of testiBottoni) {
    try {
      const btn = page.getByRole("button", { name: regex }).first();
      if (await btn.isVisible({ timeout: 1000 })) {
        await btn.click({ timeout: 2000 });
        await page.waitForTimeout(800);
        return;
      }
    } catch (_) {}
  }
}

async function cercaTabella(page, url) {
  console.log("Apro:", url);
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(2000);
  await provaChiudiBanner(page);

  try {
    await page.waitForLoadState("networkidle", { timeout: 15000 });
  } catch (_) {}

  await page.waitForTimeout(2000);

  const count = await page.locator("table.table_ranking").count();
  console.log("Tabelle .table_ranking trovate:", count);

  if (count > 0) {
    return await page.locator("table.table_ranking").first().evaluate((el) => el.outerHTML);
  }
  return null;
}

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox"],
});

try {
  const context = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    locale: "it-IT",
    viewport: { width: 1366, height: 900 },
  });

  const page = await context.newPage();
  page.setDefaultTimeout(45000);

  let tableHtml = await cercaTabella(page, URL_RISULTATI);

  if (!tableHtml) {
    tableHtml = await cercaTabella(page, URL_CLASSIFICA);
  }

  if (!tableHtml) {
    const titolo = await page.title();
    const urlFinale = page.url();
    const testoSpezzone = await page.evaluate(() =>
      document.body ? document.body.innerText.slice(0, 800) : "NO_BODY"
    );
    console.log("Titolo pagina:", titolo);
    console.log("URL finale:", urlFinale);
    console.log("Testo pagina:", testoSpezzone);
    throw new Error("Tabella table.table_ranking non trovata né su Risultati né su Classifica");
  }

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
