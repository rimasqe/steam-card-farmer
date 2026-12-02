const SteamUser = require('steam-user');
const axios = require('axios');
const cheerio = require('cheerio');
const readline = require('readline');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise((res) => rl.question(q, res));

const client = new SteamUser();
let cookies = [];

async function getDropGames() {
  const games = new Map();   // appid -> oyun (tekrarlar otomatik elenir)
  const seen = new Set();    // gorulen tum oyunlar
  for (let page = 1; page <= 30; page++) {
    console.log('Sayfa okunuyor:', page);
    const { data } = await axios.get(
      `https://steamcommunity.com/my/badges?l=english&p=${page}`,
      { headers: { Cookie: cookies.join('; ') }, timeout: 30000 }
    );
    const $ = cheerio.load(data);
    const rows = $('.badge_row');
    if (!rows.length) break;

    let newOnThisPage = 0;
    rows.each((_, el) => {
      const row = $(el);
      const link = row.find('.badge_row_overlay').attr('href') || '';
      const id = link.match(/gamecards\/(\d+)/);
      if (!id) return;
      const appid = Number(id[1]);

      if (!seen.has(appid)) {
        seen.add(appid);
        newOnThisPage++;
      }

      const info = row.find('.progress_info_bold').text();
      const m = info.match(/(\d+)\s+card drops?\s+remaining/i);
      if (!m) return;

      games.set(appid, {
        appid,
        name: row.find('.badge_title').text().trim().replace(/\s+/g, ' '),
        left: Number(m[1]),
      });
    });

    console.log('  Taranan oyun:', seen.size, '| Kart hakki kalan:', games.size);
    if (newOnThisPage === 0) break; // yeni oyun yoksa sayfalar bitti
  }
  return [...games.values()];
}

async function refresh() {
  try {
    console.log('Rozet sayfasi okunuyor...');
    const games = await getDropGames();
    if (!games.length) {
      console.log('Karti kalan oyun yok, bitti.');
      client.gamesPlayed([]);
      client.logOff();
      process.exit(0);
    }
    const batch = games.slice(0, 32);
    console.log(`Karti kalan ${games.length} oyun var, ${batch.length} tanesi idle ediliyor:`);
    batch.forEach((g) => console.log(` - ${g.name} (${g.left} kart kaldi)`));
    client.gamesPlayed(batch.map((g) => g.appid));
  } catch (e) {
    console.log('Liste alinamadi:', e.message);
  }
}

client.on('steamGuard', async (domain, callback) => {
  console.log('Steam Guard isteniyor...');
  callback(await ask('Steam Guard kodu: '));
});

client.on('loggedOn', () => {
  console.log('GIRIS BASARILI');
  client.setPersona(SteamUser.EPersonaState.Online);
  client.webLogOn();
});

client.on('webSession', (sessionID, c) => {
  console.log('Web oturumu acildi');
  cookies = c;
  refresh();
  setInterval(refresh, 30 * 60 * 1000);
});

client.on('error', (err) => console.log('HATA:', err.message, '|', err.eresult));
client.on('disconnected', (e, m) => console.log('Baglanti koptu:', e, m));

process.on('SIGINT', () => {
  client.gamesPlayed([]);
  client.logOff();
  process.exit(0);
});

(async () => {
  const accountName = await ask('Kullanici adi: ');
  const password = await ask('Sifre: ');
  console.log('Giris yapiliyor, bekle...');
  client.logOn({ accountName, password });
})();