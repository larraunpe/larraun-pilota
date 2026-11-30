
import https from "https";
import { JSDOM } from "jsdom";
import fs from "fs/promises";

const BASE_URL = "https://www.fnpelota.com/pub/cartelera.asp";

function postFormDataWithLanguage(weekNumber, language) {
  return new Promise((resolve, reject) => {
    const url = `${BASE_URL}?idioma=${language}`;
    const urlObj = new URL(url);

    const formParams = {
      selSemana: weekNumber.toString(),
      selCompeticion: "0",
      selClubMedio: "0",
      rbOrden: "1"
    };

    if (language === "eu") {
      formParams.idioma = "eu";
    }

    const postData = new URLSearchParams(formParams).toString();

    const options = {
      hostname: urlObj.hostname,
      path: urlObj.pathname + urlObj.search,
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Content-Length": Buffer.byteLength(postData),
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9",
        "Accept-Language": "eu,es;q=0.9,en;q=0.8",
        "Origin": "https://www.fnpelota.com",
        "Referer": `https://www.fnpelota.com/pub/cartelera.asp?idioma=${language}`
      }
    };

    const req = https.request(options, (res) => {
      let data = "";

      res.on("data", chunk => data += chunk);

      res.on("end", () => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(`FNP respondió con HTTP ${res.statusCode}`));
          return;
        }
        resolve(data);
      });
    });

    req.on("error", reject);
    req.write(postData);
    req.end();
  });
}

// Número de semana ISO
function getWeekNumber(date) {
  const d = new Date(Date.UTC(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  ));

  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));

  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));

  return Math.ceil(
    (((d - yearStart) / 86400000) + 1) / 7
  );
}

// Obtener el lunes de la semana anterior
function getPreviousWeekNumber() {
  const today = new Date();
  const day = today.getDay();

  // Días transcurridos desde el lunes de esta semana
  const daysSinceMonday = (day + 6) % 7;

  const previousMonday = new Date(today);
  previousMonday.setDate(
    today.getDate() - daysSinceMonday - 7
  );

  console.log(
    `📅 Lunes de la semana anterior: ${previousMonday.toLocaleDateString("es-ES")}`
  );

  return getWeekNumber(previousMonday);
}

// Conversiones de parejas: mismas reglas que el scraper actual
const CONVERSION = [
  {
    match: "ARAXES (G. Arraztio - U. Ariztimuño)",
    value: "ARAXES - LARRAUN (G. Arraztio - U. Ariztimuño)"
  },
  {
    match: "ABAXITABIDEA (P. Aginaga - X. Goldaracena)",
    value: "ABAXITABIDEA – LARRAUN (P. Aginaga - X. Goldaracena)"
  },
  {
    match: "UMORE ONA (A. Sagardui - J. Sotil)",
    value: "UMORE ONA - LARRAUN (A. Sagardui - J. Sotil)"
  },
  {
    match: "DOS PAREDES (O. Sarasibar - M. Galartza)",
    value: "DOS PAREDES - LARRAUN (O. Sarasibar - M. Galartza)"
  },
  {
    match: "ARAXES (A. Gorostidi - E. Jaka)",
    value: "ARAXES – LARRAUN (A. Gorostidi - E. Jaka)"
  }
];

function convertirPareja(texto) {
  if (!texto || texto === "-") return "-";

  const limpio = texto.replace(/\s+/g, " ").trim();

  for (const rule of CONVERSION) {
    if (limpio.includes(rule.match)) {
      return rule.value;
    }
  }

  return limpio;
}

async function main() {
  try {
    const weekNumber = getPreviousWeekNumber();

    console.log(`📅 Recuperando semana anterior: #${weekNumber}`);

    console.log("\n📤 Consultando FNP en EUSKERA...");

    const html = await postFormDataWithLanguage(weekNumber, "eu");

    console.log(`✅ HTML recibido: ${html.length} caracteres`);

    // Guardar HTML para poder investigar posibles problemas
    await fs.mkdir("data", { recursive: true });
    await fs.writeFile("data/debug-semana-anterior.html", html);

    const dom = new JSDOM(html);
    const document = dom.window.document;

    const allRows = document.querySelectorAll("tr");

    console.log(`📊 Filas encontradas: ${allRows.length}`);

    const partidos = [];
    let filasConFecha = 0;

    for (const row of allRows) {
      const cells = row.querySelectorAll("td");

      // Necesitamos al menos 7 celdas
      if (cells.length >= 7) {
        const firstCellText = cells[0].textContent.trim();

        if (/^\d{4}\/\d{2}\/\d{2}$/.test(firstCellText)) {
          filasConFecha++;

          const fecha = firstCellText;
          const hora = cells[1]?.textContent.trim() || "-";
          const zkia = cells[2]?.textContent.trim() || "-";
          const fronton = cells[3]?.textContent.trim() || "-";

          let etxekoa = cells[4]?.textContent.trim() || "";
          let kanpokoak = cells[5]?.textContent.trim() || "";
          const lehiaketa = cells[6]?.textContent.trim() || "";

          etxekoa = etxekoa.replace(/\s+/g, " ").trim();
          kanpokoak = kanpokoak.replace(/\s+/g, " ").trim();

          const etxekoaConvertido = convertirPareja(etxekoa);
          const kanpokoakConvertido = convertirPareja(kanpokoak);

          const textoCompleto =
            `${etxekoaConvertido} ${kanpokoakConvertido}`.toUpperCase();

          // Solo partidos en los que participa LARRAUN
          if (textoCompleto.includes("LARRAUN")) {
            console.log(`✅ ${fecha} - ${fronton}`);
            console.log(
              `   ${etxekoaConvertido} vs ${kanpokoakConvertido}`
            );
            console.log(`   Fase/competición: ${lehiaketa}`);

            partidos.push({
              fecha,
              hora,
              zkia,
              fronton,
              etxekoa: etxekoaConvertido,
              kanpokoak: kanpokoakConvertido,
              lehiaketa
            });
          }
        }
      }
    }

    console.log(`\n📊 Filas con fecha: ${filasConFecha}`);
    console.log(`📊 Partidos de Larraun: ${partidos.length}`);

    const output = {
      fecha_generacion: new Date().toISOString(),
      semana_numero: weekNumber,
      total_partidos: partidos.length,
      partidos
    };

    const filename = "data/cartelera-semana-anterior.json";

    await fs.writeFile(
      filename,
      JSON.stringify(output, null, 2)
    );

    console.log(`\n✅ Archivo guardado: ${filename}`);

  } catch (err) {
    console.error("❌ ERROR:", err);
    process.exit(1);
  }
}

main();
