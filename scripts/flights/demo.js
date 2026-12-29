/* ---- 見本 (デモ) ----
 * ファイルを用意する前に、何ができるかを見てもらうための架空の 1 年。本物の CSV と
 * 同じ形にして同じ道筋で読むので、再生も本物と変わらない。便名も架空のもの。
 */
const DEMO_CITIES = {
  NRT: "Tokyo / Narita (NRT/RJAA)", HND: "Tokyo / Haneda (HND/RJTT)", KMQ: "Komatsu / Komatsu (KMQ/RJNK)",
  KMI: "Miyazaki / Miyazaki (KMI/RJFM)", HKD: "Hakodate / Hakodate (HKD/RJCH)", DPS: "Denpasar / Ngurah Rai (DPS/WADD)",
  YVR: "Vancouver / Vancouver (YVR/CYVR)", JFK: "New York / John F. Kennedy (JFK/KJFK)", KEF: "Reykjavik / Keflavik (KEF/BIKF)",
  CPH: "Copenhagen / Kastrup (CPH/EKCH)", BUD: "Budapest / Ferenc Liszt (BUD/LHBP)", DOH: "Doha / Hamad (DOH/OTHH)",
  CPT: "Cape Town / Cape Town (CPT/FACT)", AKL: "Auckland / Auckland (AKL/NZAA)", ZQN: "Queenstown / Queenstown (ZQN/NZQN)",
};
const DEMO_FLIGHTS = `
01-17 HND KMI 08:10 10:00 01:50|01-19 KMI HND 18:30 20:05 01:35|02-21 HND KMQ 09:00 10:05 01:05|02-22 KMQ HND 17:40 18:50 01:10
03-20 NRT DPS 11:00 17:30 07:30|03-25 DPS NRT 23:55 08:00 07:05|05-02 HND HKD 07:45 09:05 01:20|05-05 HKD HND 16:20 17:45 01:25
06-12 NRT YVR 17:30 10:20 08:50|06-15 YVR JFK 08:15 16:30 05:15|06-19 JFK KEF 20:30 06:20 05:50|06-22 KEF CPH 07:40 12:55 03:15
06-25 CPH BUD 10:10 12:05 01:55|06-28 BUD DOH 15:20 21:30 05:10|06-29 DOH NRT 02:20 18:10 09:50|08-08 HND KMI 07:30 09:15 01:45
08-11 KMI HND 19:00 20:35 01:35|09-12 NRT DOH 22:30 03:50 11:20|09-13 DOH CPT 07:45 16:40 09:55|09-20 CPT DOH 18:20 05:00 09:40
09-21 DOH NRT 07:00 22:45 09:45|11-03 HND KMQ 10:00 11:05 01:05|11-04 KMQ HND 18:15 19:25 01:10|12-18 NRT AKL 18:30 09:00 10:30
12-19 AKL ZQN 11:30 13:20 01:50|12-24 ZQN AKL 14:10 16:00 01:50|12-24 AKL NRT 23:40 07:10 11:30`;

function demoTable() {
  const names = ["date", "flight number", "from", "to", "dep time", "arr time", "duration"];
  const rows = DEMO_FLIGHTS.trim().split(/[|\n]/).map((line, i) => {
    const [day, from, to, ...times] = line.split(" ");
    return [`${TRIP_YEAR}-${day}`, `DEMO${i + 1}`, DEMO_CITIES[from], DEMO_CITIES[to], ...times];
  });
  return { rows, col: new Map(names.map((name, i) => [name, i])) };
}
