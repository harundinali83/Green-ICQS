// Bahasa Malaysia for English text that arrives as data (GI-37): what the rule
// engine, the services and the seed write. The database and src/domain stay in
// English; `tx()` looks the whole string up here when a screen shows it.
//
// A {placeholder} matches any text, and what it matched is looked up too, so
// "{meter} on outside schedule" also translates the meter's name. Patterns are
// tried in order: put the more specific one first. A Malay line may leave a
// placeholder out, but not add one.

/**
 * The titles src/domain/workOrderDraft.ts writes. Kept apart because a person
 * can edit a title: see `txTitle` in translator.ts.
 */
export const MS_TITLES: Readonly<Record<string, string>> = {
  "Fix {meter} overconsumption — {complex}, {location}": "Atasi penggunaan berlebihan {meter} — {complex}, {location}",
  "Restore {meter} schedule — {complex}, {location}": "Pulihkan jadual {meter} — {complex}, {location}",
  "Investigate {meter} baseload creep — {complex}, {location}":
    "Siasat peningkatan beban asas {meter} — {complex}, {location}",
  "Trace night-time flow on {meter} — {complex}, {location}": "Jejaki aliran waktu malam pada {meter} — {complex}, {location}",
  "Fix {meter} overconsumption": "Atasi penggunaan berlebihan {meter}",
  "Restore {meter} schedule": "Pulihkan jadual {meter}",
  "Investigate {meter} baseload creep": "Siasat peningkatan beban asas {meter}",
  "Trace night-time flow on {meter}": "Jejaki aliran waktu malam pada {meter}",
};

export const MS_CONTENT: Readonly<Record<string, string>> = {
  // ------------------------------------------- roles, places, meters, teams
  "Facility Manager": "Pengurus Fasiliti",
  "Maintenance Lead": "Ketua Penyelenggaraan",
  Reviewer: "Penyemak",
  "The role switcher is for demonstration and is not a security boundary.":
    "Penukar peranan adalah untuk demonstrasi dan bukan kawalan keselamatan.",
  "All zones": "Semua zon",
  "Zone A": "Zon A",
  "Zone B": "Zon B",
  "Zone C": "Zon C",
  "Other building loads": "Beban bangunan lain",
  "Chiller plant": "Loji pendingin",
  "Lighting LP-2": "Lampu LP-2",
  "Cold-chain store": "Stor rantaian sejuk",
  "Water main": "Paip air utama",
  "water main": "paip air utama",
  "Mechanical team A": "Pasukan mekanikal A",
  "Mechanical team B": "Pasukan mekanikal B",
  "BMS contractor": "Kontraktor BMS",
  "Plumbing contractor": "Kontraktor paip",
  "the team": "pasukan",

  // --------------------------------------------------------------- statuses
  Open: "Terbuka",
  "In progress": "Sedang berjalan",
  InProgress: "Sedang berjalan",
  Resolved: "Selesai",
  Critical: "Kritikal",
  High: "Tinggi",
  Medium: "Sederhana",
  Low: "Rendah",
  "Created as {status}.": "Dibuat dengan status {status}.",
  "Status changed {from} → {to}.": "Status ditukar {from} → {to}.",
  "{done} of {total} done": "{done} daripada {total} selesai",

  // --------------------------------------------------------- anomaly titles
  "{meter} drawing {percent} above baseline": "{meter} menggunakan {percent} melebihi garis asas",
  "{meter} drawing above baseline": "{meter} menggunakan tenaga melebihi garis asas",
  "{meter} on outside schedule": "{meter} hidup di luar jadual",
  "{meter} minimum load creeping up ({percent})": "Beban minimum {meter} semakin meningkat ({percent})",
  "{meter} minimum load creeping up": "Beban minimum {meter} semakin meningkat",
  "Night-time water flow {ratio}× expected": "Aliran air waktu malam {ratio}× jangkaan",
  "Night-time water flow above expected": "Aliran air waktu malam melebihi jangkaan",

  // ------------------------------------------------------- work-order toast
  "{label} created": "{label} dibuat",
  "from anomaly {label} and assigned to {team}": "daripada anomali {label} dan ditugaskan kepada {team}",

  // ------------------------------------------------------- why it was flagged
  "{severity} — excess cost above RM {rm}/day": "{severity} — kos lebihan melebihi RM {rm}/hari",
  "{severity} — excess cost at or below RM {rm}/day": "{severity} — kos lebihan pada atau di bawah RM {rm}/hari",
  "Hour-of-week median, trailing {n} weeks, per meter": "Median mengikut jam dalam minggu, {n} minggu terdahulu, bagi setiap meter",
  "Hour-of-week median, trailing {n} weeks": "Median mengikut jam dalam minggu, {n} minggu terdahulu",

  // ---------------------------------------------- rule: ahu-overconsumption
  "Clogged filters, a faulty variable-speed drive (VSD), a stuck damper, or a wrong supply-air set-point.":
    "Penapis tersumbat, pemacu kelajuan boleh ubah (VSD) rosak, peredam tersekat, atau titik set udara bekalan yang salah.",
  "Consumption > baseline × {multiplier} for ≥ {n} consecutive hours":
    "Penggunaan > garis asas × {multiplier} selama ≥ {n} jam berturut-turut",
  "Inspect and replace clogged pre-filters and bag filters on {meter}.":
    "Periksa dan tukar prapenapis dan penapis beg yang tersumbat pada {meter}.",
  "Compare VSD speed with the BMS command; recalibrate if drifting.":
    "Bandingkan kelajuan VSD dengan arahan BMS; tentukur semula jika tersasar.",
  "Check outdoor-air and return dampers for a stuck-open position.":
    "Periksa sama ada peredam udara luar dan udara balik tersekat dalam keadaan terbuka.",
  "Confirm the supply-air set-point matches the design value.":
    "Sahkan titik set udara bekalan sepadan dengan nilai reka bentuk.",
  "Re-check consumption against baseline 24 h after the fix.":
    "Semak semula penggunaan berbanding garis asas 24 jam selepas pembaikan.",

  // ----------------------------------------- rule: continuous-baseload-creep
  "Equipment no longer cycling off at low load, or cold-chain door seals failing, so the load never drops back to its usual floor.":
    "Peralatan tidak lagi berhenti secara berkala pada beban rendah, atau pengedap pintu rantaian sejuk rosak, jadi beban tidak kembali ke paras minimum biasa.",
  "Daily minimum load > baseline minimum × {multiplier} and rising, for ≥ {n} consecutive days":
    "Beban minimum harian > minimum garis asas × {multiplier} dan meningkat, selama ≥ {n} hari berturut-turut",
  "Chart the daily minimum load of {meter} for the last two weeks and note the day the rise began.":
    "Buat carta beban minimum harian {meter} bagi dua minggu terakhir dan catat hari peningkatan bermula.",
  "Check the BMS for equipment held on or no longer cycling off at low load: compressors, pumps and fans.":
    "Semak BMS untuk peralatan yang kekal hidup atau tidak lagi berhenti pada beban rendah: pemampat, pam dan kipas.",
  "Inspect cold-room door seals, gaskets and strip curtains; check defrost cycles and door-ajar alarms.":
    "Periksa pengedap pintu, gasket dan tirai jalur bilik sejuk; semak kitaran nyahfros dan penggera pintu terbuka.",
  "Look for equipment or load added to this meter since the rise began.":
    "Cari peralatan atau beban yang ditambah pada meter ini sejak peningkatan bermula.",
  "Re-check the daily minimum against baseline for three days after the fix.":
    "Semak semula minimum harian berbanding garis asas selama tiga hari selepas pembaikan.",

  // --------------------------------------------------- rule: off-hours-load
  "Lighting or equipment left on outside its schedule, or a BMS schedule override.":
    "Lampu atau peralatan dibiarkan hidup di luar jadual, atau jadual BMS telah diubah secara manual.",
  "Load during off-hours ({window}) > baseline × {multiplier} for ≥ {n} consecutive off-hours":
    "Beban di luar waktu operasi ({window}) > garis asas × {multiplier} selama ≥ {n} jam berturut-turut di luar waktu operasi",
  "Check the BMS lighting and equipment schedule for {meter} against the agreed off-hours.":
    "Semak jadual lampu dan peralatan BMS bagi {meter} berbanding waktu luar operasi yang dipersetujui.",
  "Look for a manual or temporary override left active in the BMS.":
    "Cari perubahan manual atau sementara yang masih aktif dalam BMS.",
  "Test occupancy sensors and photocells in the zone; replace any stuck on.":
    "Uji penderia kehadiran dan fotosel di zon tersebut; tukar yang tersekat dalam keadaan hidup.",
  "Walk the zone during off-hours and switch off anything left running.":
    "Ronda zon di luar waktu operasi dan matikan apa-apa yang masih hidup.",
  "Re-check off-hours consumption against baseline the next night.":
    "Semak semula penggunaan di luar waktu operasi berbanding garis asas pada malam berikutnya.",

  // ------------------------------------------------------ rule: water-surge
  "A leak, a running cistern, or a cooling-tower overflow.":
    "Kebocoran, tangki air pam yang sentiasa mengalir, atau limpahan menara pendinginan.",
  "Night flow ({window}) > baseline × {night} for ≥ {n} consecutive night hours, or daily use > baseline × {daily}":
    "Aliran malam ({window}) > garis asas × {night} selama ≥ {n} jam malam berturut-turut, atau penggunaan harian > garis asas × {daily}",
  "Read {meter} at night with all known use shut off, and record the flow rate.":
    "Baca {meter} pada waktu malam dengan semua penggunaan yang diketahui ditutup, dan rekodkan kadar aliran.",
  "Check cooling-tower make-up valves and overflows for water running to drain.":
    "Periksa injap air tambahan dan limpahan menara pendinginan untuk air yang mengalir ke longkang.",
  "Walk the washrooms for running cisterns and stuck urinal flush valves.":
    "Periksa tandas untuk tangki air pam yang sentiasa mengalir dan injap pam urinal yang tersekat.",
  "Isolate zones one at a time to locate a leak; call in leak detection if none is found.":
    "Asingkan zon satu demi satu untuk mencari kebocoran; panggil pakar pengesanan kebocoran jika tidak ditemui.",
  "Re-check night flow against baseline the next night.":
    "Semak semula aliran malam berbanding garis asas pada malam berikutnya.",

  // ------------------------------------------- savings and report: whole lines
  "Electricity tariff: {value} (demo value, {source})": "Tarif elektrik: {value} (nilai demo, {source})",
  "Electricity tariff: {value} ({source})": "Tarif elektrik: {value} ({source})",
  "Water tariff: {value} (demo value, {source})": "Tarif air: {value} (nilai demo, {source})",
  "Water tariff: {value} ({source})": "Tarif air: {value} ({source})",
  "Grid emission factor: {value} (demo value, {source})": "Faktor pelepasan grid: {value} (nilai demo, {source})",
  "Grid emission factor: {value} ({source})": "Faktor pelepasan grid: {value} ({source})",
  "Duration avoided: {n} days of excess per resolved anomaly (demo assumption)":
    "Tempoh dielakkan: {n} hari lebihan bagi setiap anomali yang selesai (andaian demo)",
  "Duration avoided: {n} days of excess per resolved anomaly ({source})":
    "Tempoh dielakkan: {n} hari lebihan bagi setiap anomali yang selesai ({source})",
  "Excess avoided: {amount}/day × {n} days": "Lebihan dielakkan: {amount}/hari × {n} hari",
  "Emissions: electricity only; water savings count no CO₂e":
    "Pelepasan: elektrik sahaja; tiada CO₂e dikira bagi penjimatan air",
  "Daily excess rounded to the nearest {amount}": "Lebihan harian dibundarkan kepada {amount} terdekat",
  "Annualising: daily excess avoided × {n}": "Pengiraan tahunan: lebihan harian dielakkan × {n}",
  "Baseline: {description}": "Garis asas: {description}",
  "Energy: 1 kWh = {gj} GJ (3.6 MJ); water adds no energy": "Tenaga: 1 kWh = {gj} GJ (3.6 MJ); air tidak menambah tenaga",
  "Pilot coverage: {n} of {total} complexes, {percent}% of annual utility spend":
    "Liputan projek rintis: {n} daripada {total} kompleks, {percent}% daripada perbelanjaan utiliti tahunan",
  "Target: {percent}% utility reduction = RM {lower}M – {upper}M per year":
    "Sasaran: pengurangan utiliti {percent}% = RM {lower} juta – {upper} juta setahun",

  // ---------------------------------- the same lines, split into name and value
  "Electricity tariff": "Tarif elektrik",
  "Water tariff": "Tarif air",
  "Grid emission factor": "Faktor pelepasan grid",
  "Duration avoided": "Tempoh dielakkan",
  "Excess avoided": "Lebihan dielakkan",
  Emissions: "Pelepasan",
  Annualising: "Pengiraan tahunan",
  Baseline: "Garis asas",
  Energy: "Tenaga",
  "Pilot coverage": "Liputan projek rintis",
  Target: "Sasaran",
  "{n} days of excess per resolved anomaly": "{n} hari lebihan bagi setiap anomali yang selesai",
  "electricity only; water savings count no CO₂e": "elektrik sahaja; tiada CO₂e dikira bagi penjimatan air",
  "daily excess avoided × {n}": "lebihan harian dielakkan × {n}",
  "1 kWh = {gj} GJ (3.6 MJ); water adds no energy": "1 kWh = {gj} GJ (3.6 MJ); air tidak menambah tenaga",
  "{n} of {total} complexes, {percent}% of annual utility spend":
    "{n} daripada {total} kompleks, {percent}% daripada perbelanjaan utiliti tahunan",
  "{percent}% utility reduction = RM {lower}M – {upper}M per year":
    "pengurangan utiliti {percent}% = RM {lower} juta – {upper} juta setahun",
  "demo value, {source}": "nilai demo, {source}",
  "demo value": "nilai demo",
  "demo assumption": "andaian demo",

  // -------------------------------------------------------- sources and units
  "modelling assumption, configurable": "andaian model, boleh diubah",
  "Energy Commission RP4 base tariff, Peninsular Malaysia, Jul 2025–Dec 2027":
    "Tarif asas RP4 Suruhanjaya Tenaga, Semenanjung Malaysia, Jul 2025–Dis 2027",
  "Ranhill SAJ non-domestic tariff above 35 m³, from Aug 2025": "Tarif bukan domestik Ranhill SAJ melebihi 35 m³, mulai Ogos 2025",
  "JKR solar benchmark, derived from 791 tCO₂e per 1,070 MWh in the KKR press release, 2026":
    "Penanda aras solar JKR, dikira daripada 791 tCO₂e bagi 1,070 MWh dalam siaran media KKR, 2026",
  "JKR Solar Energy Purchasing example, 2019: solar RM 0.43 against grid RM 0.509 per kWh":
    "Contoh Pembelian Tenaga Solar JKR, 2019: solar RM 0.43 berbanding grid RM 0.509 setiap kWh",
  "KKR press release, 14 Oct 2026: 13,200 MWh a year from 9.68 MWp":
    "Siaran media KKR, 14 Okt 2026: 13,200 MWh setahun daripada 9.68 MWp",
  "of the grid tariff": "daripada tarif grid",
  "kWh/kWp a year": "kWh/kWp setahun",
  "NASA POWER climatology, 2001–2025 (ALLSKY_SFC_SW_DWN)": "Klimatologi NASA POWER, 2001–2025 (ALLSKY_SFC_SW_DWN)",

  // ----------------------------------------------------------- report: policy
  "MVP estimates on synthetic data": "Anggaran MVP berdasarkan data sintetik",
  "Meter-level records, anomalies and closed actions give Registered Energy Managers the evidence trail for complexes at or above the {gj} GJ/yr threshold.":
    "Rekod peringkat meter, anomali dan tindakan yang selesai memberi Pengurus Tenaga Berdaftar jejak bukti bagi kompleks pada atau melebihi ambang {gj} GJ/tahun.",
  "Turns federal-building decarbonisation into measured operational savings: {n} tCO₂e avoided in this period.":
    "Menukar penyahkarbonan bangunan persekutuan kepada penjimatan operasi yang diukur: {n} tCO₂e dielakkan dalam tempoh ini.",
  "Water baselines and night-flow leak detection ({orders}) support water-efficiency goals.":
    "Garis asas air dan pengesanan kebocoran aliran malam ({orders}) menyokong matlamat kecekapan air.",
  "Water baselines and night-flow leak detection support water-efficiency goals.":
    "Garis asas air dan pengesanan kebocoran aliran malam menyokong matlamat kecekapan air.",

  // ------------------------------------------------------------ form messages
  "Check the highlighted fields.": "Semak medan yang ditandakan.",
  Required: "Wajib diisi",
  "Too big: expected string to have <={n} characters": "Terlalu panjang: maksimum {n} aksara",
  "Enter a title": "Masukkan tajuk",
  "Choose a team": "Pilih pasukan",
  "Choose a team from the list.": "Pilih pasukan daripada senarai.",
  "Choose a team from the list": "Pilih pasukan daripada senarai",
  "Enter a due date": "Masukkan tarikh akhir",
  "Due date cannot be in the past": "Tarikh akhir tidak boleh sebelum hari ini",
  "Add at least one step": "Tambah sekurang-kurangnya satu langkah",
  "Add a summary of what was done": "Tambah ringkasan tindakan yang diambil",
  "Choose a root cause": "Pilih punca sebenar",
  "Enter the resolved date": "Masukkan tarikh diselesaikan",
  "Resolved date cannot be in the future": "Tarikh diselesaikan tidak boleh selepas hari ini",
  "Write a note before adding it": "Tulis nota sebelum menambahnya",
  "Keep the note under {n} characters": "Pastikan nota kurang daripada {n} aksara",
  "Keep the name under {n} characters": "Pastikan nama kurang daripada {n} aksara",
  "Enter the electricity use in kWh, e.g. 1,000,000": "Masukkan penggunaan elektrik dalam kWh, contohnya 1,000,000",
  "Electricity use cannot be negative": "Penggunaan elektrik tidak boleh negatif",
  "Enter 1,000,000,000 kWh or less": "Masukkan 1,000,000,000 kWh atau kurang",
  "Enter a saving between 0 and 100%, e.g. 7.5": "Masukkan penjimatan antara 0 hingga 100%, contohnya 7.5",
  "Enter a saving between 0 and 100%": "Masukkan penjimatan antara 0 hingga 100%",

  // ---------------------------------------------------------- service messages
  "{role} cannot {action}. Reviewers have a read-only view.":
    "{role} tidak dibenarkan melakukan tindakan ini. Penyemak hanya boleh membaca.",
  "Unknown role.": "Peranan tidak dikenali.",
  "Unknown language.": "Bahasa tidak dikenali.",
  "Unknown work order": "Arahan kerja tidak dikenali",
  "The demo could not be reset. Wait a moment and try again.": "Demo tidak dapat diset semula. Tunggu sebentar dan cuba lagi.",
  "Reset demo is turned off in production. Set ALLOW_DEMO_RESET=true to allow it.":
    "Set semula demo dimatikan dalam persekitaran pengeluaran. Tetapkan ALLOW_DEMO_RESET=true untuk membenarkannya.",
  "This work order no longer exists.": "Arahan kerja ini tidak lagi wujud.",
  "This step is no longer on the work order.": "Langkah ini tiada lagi dalam arahan kerja.",
  "Someone else changed this work order. Reload it to see its current status.":
    "Orang lain telah mengubah arahan kerja ini. Muat semula untuk melihat status semasa.",
  "This anomaly already has an active work order.": "Anomali ini sudah mempunyai arahan kerja aktif.",
  "{label} already has an active work order, {order}.": "{label} sudah mempunyai arahan kerja aktif, {order}.",
  "This anomaly is no longer detected.": "Anomali ini tidak lagi dikesan.",
  "No savings were stored for this work order.": "Tiada penjimatan disimpan bagi arahan kerja ini.",
  "{label} is no longer detected, so its savings cannot be estimated.":
    "{label} tidak lagi dikesan, jadi penjimatannya tidak dapat dianggarkan.",
  "{label} is no longer detected, so its savings cannot be computed.":
    "{label} tidak lagi dikesan, jadi penjimatannya tidak dapat dikira.",
  "{label} is resolved, so its steps can no longer change.": "{label} telah selesai, jadi langkahnya tidak boleh diubah lagi.",
  "{label} is resolved, so its notes can no longer change.": "{label} telah selesai, jadi notanya tidak boleh diubah lagi.",
  "A resolved work order cannot change status (tried Resolved → {to})":
    "Status arahan kerja yang telah selesai tidak boleh diubah (cubaan Selesai → {to})",
  "A work order cannot go from {from} to {to}": "Arahan kerja tidak boleh ditukar daripada {from} kepada {to}",
};

/**
 * Titles, notes, step notes and summaries in data/work-orders.json that a
 * person could also have typed. Kept apart so that only these are translated
 * there, and a typed "Open" is not: see `txTyped` in translator.ts.
 */
export const MS_SEEDED: Readonly<Record<string, string>> = {
  "Repair leaking cistern": "Baiki tangki air pam yang bocor",
  "Replace AHU-1 filters": "Tukar penapis AHU-1",
  "Restore lighting schedule, Zone C": "Pulihkan jadual lampu, Zon C",
  "Night flow 7.3 m³/h with all known use shut off, against about 4.5 expected.":
    "Aliran malam 7.3 m³/jam dengan semua penggunaan yang diketahui ditutup, berbanding kira-kira 4.5 yang dijangka.",
  "Cooling-tower make-up valves OK.": "Injap air tambahan menara pendinginan OK.",
  "Running cistern found in Zone B; flush-valve seal worn.":
    "Tangki air pam yang sentiasa mengalir ditemui di Zon B; pengedap injap pam haus.",
  "Not needed once the cistern was found.": "Tidak diperlukan selepas tangki air pam itu ditemui.",
  "Night flow back to baseline.": "Aliran malam kembali ke garis asas.",
  "Seal replaced on the running cistern in Zone B. Will check night flow tonight.":
    "Pengedap pada tangki air pam di Zon B telah ditukar. Aliran malam akan disemak malam ini.",
  "Replaced the worn flush-valve seal on a running cistern in Zone B; night flow is back to baseline.":
    "Menukar pengedap injap pam yang haus pada tangki air pam di Zon B; aliran malam kembali ke garis asas.",
  "Pre-filters and bag filters heavily loaded; replaced.": "Prapenapis dan penapis beg sangat kotor; telah ditukar.",
  "VSD tracking the BMS command.": "VSD mengikut arahan BMS.",
  "Dampers OK.": "Peredam OK.",
  "Set-point matches the design value.": "Titik set sepadan dengan nilai reka bentuk.",
  "Consumption back within baseline.": "Penggunaan kembali dalam garis asas.",
  "Filters were well past their change date. Added AHU-1 to the monthly filter round.":
    "Penapis telah jauh melepasi tarikh penukaran. AHU-1 ditambah ke dalam pusingan penapis bulanan.",
  "Replaced clogged pre-filters and bag filters on AHU-1; consumption is back within baseline.":
    "Menukar prapenapis dan penapis beg yang tersumbat pada AHU-1; penggunaan kembali dalam garis asas.",
  "Schedule for LP-2 was set to always on.": "Jadual LP-2 telah ditetapkan kepada sentiasa hidup.",
  "Manual override left active after maintenance; cleared.":
    "Perubahan manual dibiarkan aktif selepas penyelenggaraan; telah dibatalkan.",
  "Sensors OK.": "Penderia OK.",
  "Two nights back at baseline.": "Dua malam kembali pada garis asas.",
  "Override cleared and the off-hours schedule restored for Zone C.":
    "Perubahan manual dibatalkan dan jadual luar waktu operasi dipulihkan bagi Zon C.",
  "Cleared a BMS override left on after maintenance and restored the off-hours lighting schedule for Zone C.":
    "Membatalkan perubahan manual BMS yang dibiarkan aktif selepas penyelenggaraan dan memulihkan jadual lampu luar waktu operasi bagi Zon C.",
  "Rise began on 24 Nov.": "Peningkatan bermula pada 24 Nov.",
  "Condenser water pump held on at low load; checking the BMS sequence.":
    "Pam air pemeluwap kekal hidup pada beban rendah; urutan BMS sedang disemak.",
  "Pump sequence change logged on 23 Nov. Waiting for the BMS contractor to review it.":
    "Perubahan urutan pam direkodkan pada 23 Nov. Menunggu kontraktor BMS menyemaknya.",
};
