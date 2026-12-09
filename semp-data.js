// Semp reference data: sectors, index look-through weights, stock sectors, stress scenarios.
// Index weights are approximate snapshots from public factsheets (dates in asOf) and drift over time.
window.SEMP_DATA = (() => {
  const SECTORS = [
    ['tech', 'Technology'], ['comm', 'Communication'], ['disc', 'Consumer discretionary'], ['stap', 'Consumer staples'],
    ['hlth', 'Health care'], ['fin', 'Financials'], ['indu', 'Industrials'], ['ener', 'Energy'], ['matl', 'Materials'],
    ['real', 'Real estate'], ['util', 'Utilities'], ['bond', 'Bonds'], ['gold', 'Gold'], ['cash', 'Cash'],
  ];
  const w = o => o; // readability
  const INDEX = {
    sp500:   { label: 'S&P 500', asOf: 'late 2026, approx.', w: w({ tech: 38, fin: 12, comm: 10, disc: 10, hlth: 8.5, indu: 8, stap: 4.5, ener: 3, util: 2, matl: 1.8, real: 2.2 }) },
    ndx:     { label: 'Nasdaq-100', asOf: 'Jul 2026', w: w({ tech: 57.9, comm: 12.3, disc: 11.8, stap: 6.3, hlth: 5, indu: 4, util: 1.3, matl: 0.6, fin: 0.4, ener: 0.4 }) },
    ftse100: { label: 'FTSE 100', asOf: 'Dec 2025', w: w({ fin: 26.15, stap: 15.15, indu: 14.94, hlth: 13.79, ener: 9.45, matl: 7.09, disc: 4.91, util: 4.43, comm: 2, real: 1, tech: 1.09 }) },
    ftse250: { label: 'FTSE 250', asOf: 'approx.', w: w({ fin: 30, indu: 22, disc: 15, real: 10, tech: 5, comm: 5, stap: 4, matl: 3, hlth: 2, util: 2, ener: 2 }) },
    acwi:    { label: 'Global all-world (MSCI ACWI)', asOf: 'Oct 2026', w: w({ tech: 31.18, fin: 16.63, indu: 10.23, disc: 9.36, comm: 8.57, hlth: 7.04, stap: 5.09, ener: 4.49, matl: 3.45, util: 2.44, real: 1.53 }) },
    world:   { label: 'Developed world (MSCI World)', asOf: 'Jun 2026', w: w({ tech: 30.27, fin: 15.88, indu: 11.64, disc: 9.08, comm: 8.91, hlth: 8.07, stap: 5.01, ener: 3.59, matl: 3.3, util: 2.6, real: 1.67 }) },
    em:      { label: 'Emerging markets', asOf: 'approx.', w: w({ tech: 28, fin: 22, disc: 12, comm: 10, indu: 7, matl: 6, ener: 4, stap: 4, hlth: 3, util: 2.5, real: 1.5 }) },
    japan:   { label: 'Japan', asOf: 'approx.', w: w({ indu: 23, disc: 17, fin: 15, tech: 13, comm: 8, hlth: 7, stap: 6, matl: 5, real: 3, util: 1, ener: 1 }) },
    nuclear: { label: 'Uranium and nuclear fund', asOf: 'approx.', w: w({ ener: 45, util: 30, indu: 20, matl: 5 }) },
    clean:   { label: 'Clean energy fund', asOf: 'approx.', w: w({ util: 50, tech: 25, indu: 25 }) },
    infra:   { label: 'Global infrastructure fund', asOf: 'approx.', w: w({ util: 40, indu: 35, ener: 20, real: 5 }) },
    europe:  { label: 'Europe', asOf: 'approx.', w: w({ fin: 23, indu: 19, hlth: 14, stap: 9, disc: 8, tech: 8, matl: 5, ener: 4.5, util: 4.5, comm: 3.5, real: 1.5 }) },
    bond:    { label: 'Bond fund', asOf: '', w: { bond: 100 } },
    gold:    { label: 'Gold', asOf: '', w: { gold: 100 } },
    cash:    { label: 'Cash / money market', asOf: '', w: { cash: 100 } },
  };
  for (const n of [20, 40, 60, 80]) {
    const o = {}; for (const [k, v] of Object.entries(INDEX.acwi.w)) o[k] = v * n / 100; o.bond = 100 - n;
    INDEX['ls' + n] = { label: `LifeStrategy ${n}% equity`, asOf: 'approx.', w: o };
  }
  for (const [k, l] of SECTORS.slice(0, 11)) INDEX['sec_' + k] = { label: l + ' sector fund', asOf: '', w: { [k]: 100 } };

  // [pattern on "TICKER NAME", index key]. First match wins, so specific before general.
  // [pattern on "TICKER NAME", index key, only-if-the-name-looks-like-a-fund]. First match wins.
  // Theme and sector patterns need a fund-like name, so a company such as "NANO Nuclear Energy" isn't mistaken for a fund.
  const FUNDS = [
    [/LIFESTRATEGY\s*20|VGL20/, 'ls20'], [/LIFESTRATEGY\s*40|VGL40/, 'ls40'], [/LIFESTRATEGY\s*60|VGL60/, 'ls60'], [/LIFESTRATEGY\s*80|VGL80/, 'ls80'], [/LIFESTRATEGY\s*100|VGL100/, 'acwi'],
    [/MONEY MARKET|ULTRA ?SHORT|\bCSH2\b|\bXEON\b|\bERNS\b/, 'cash'],
    [/GOLD|\bSGLN\b|\bPHAU\b|\bIGLN\b|\bSGLD\b/, 'gold', true],
    [/BOND|GILT|TREASUR|AGGREGATE|\bTIPS\b|INFLATION[- ]LINKED|INDEX[- ]LINKED|\bIGLT\b|\bVGOV\b|\bAGGG\b|\bVAGP\b|\bIGLS\b|\bTLT\b|\bBND\b/, 'bond'],
    [/URANIUM|NUCLEAR/, 'nuclear', true],
    [/CLEAN ENERGY|RENEWABLE ENERGY|\bINRG\b|\bICLN\b/, 'clean', true],
    [/INFRASTRUCTURE|\bINFR\b/, 'infra', true],
    [/NASDAQ|\bEQQQ\b|\bQQQM?\b|\bCNX1\b|\bEQGB\b|\bCNDX\b/, 'ndx'],
    [/S\s*&\s*P\s*500|S&P500|\bSNP\s*500\b|\bSP\s*500\b|\bSPX\b|\bVUSA\b|\bVUAG\b|\bCSPX\b|\bSPY\b|\bVOO\b|\bIVV\b|\bSPXL\b|\bSPXP\b|\bVTI\b|\bTOTAL (US )?STOCK/, 'sp500'],
    [/MSCI USA|NORTH AMERICA|US EQUITY|\bUSA\b/, 'sp500', true],
    [/FTSE\s*250|\bVMID\b|\bMIDD\b/, 'ftse250'],
    [/FTSE\s*100|\bVUKE\b|\bVUKG\b|\bISF\b|\bCUKX\b|FTSE UK|UK EQUITY|\bVUKX\b/, 'ftse100'],
    [/ALL[\s-]*WORLD|\bACWI\b|\bVWRL\b|\bVWRP\b|\bSSAC\b|\bISAC\b|GLOBAL ALL CAP|\bVT\b|\bHMWD\b|FTSE GLOBAL/, 'acwi'],
    [/EMERGING|\bVFEM\b|\bEMIM\b|\bEIMI\b|\bVWO\b|\bIEMG\b/, 'em'],
    [/\bEM\b/, 'em', true],
    [/MSCI WORLD|DEVELOPED WORLD|\bSWDA\b|\bIWDA\b|\bVEVE\b|\bXDWD\b|\bHMWO\b|\bVHVG\b/, 'world'],
    [/JAPAN|\bVJPN\b|\bIJPN\b|\bSJPA\b|NIKKEI|TOPIX/, 'japan', true],
    [/ASIA PACIFIC|\bVAPX\b|\bCPXJ\b|CHINA|INDIA|\bFXI\b|\bINDA\b/, 'em', true],
    [/HIGH DIVIDEND|\bVHYL\b|\bVHYG\b/, 'acwi'],
    [/UK DIVIDEND|\bIUKD\b|\bUKDV\b/, 'ftse100'],
    [/EUROPE|\bVEUR\b|\bVERX\b|\bIEUX\b|EURO STOXX|STOXX/, 'europe', true],
    [/TECHNOLOGY|\bIITU\b|\bXLK\b|\bVGT\b|SEMICONDUCTOR|\bSMH\b|\bSOXX\b/, 'sec_tech', true],
    [/HEALTH ?CARE|\bXLV\b/, 'sec_hlth', true], [/\bENERGY\b|\bXLE\b/, 'sec_ener', true], [/FINANCIALS|BANKS|\bXLF\b/, 'sec_fin', true],
    [/UTILITIES|\bXLU\b/, 'sec_util', true], [/REIT|PROPERTY|REAL ESTATE|\bIWDP\b/, 'sec_real', true],
    [/\b(WORLD|GLOBAL)\b/, 'world', true],
  ];

  // Common single stocks by GICS sector (T212 uses a trailing dot for some LSE tickers).
  const S = {
    tech: 'SEDG ENPH SAP IFX STMPA NOKIA ERIC CAP DSY ADYEN SAP U DOCU ZM OKTA MDB HUBS GTLB PATH IONQ SOUN AI MARA RIOT ENPH FSLR ON NXPI STM INFY WIT HPE STX WDC KEYS TER GFS SMSN AAPL MSFT NVDA AVGO ORCL CRM ADBE AMD INTC CSCO QCOM TXN IBM NOW INTU AMAT MU LRCX KLAC ADI PANW CRWD SNPS CDNS ANET PLTR SHOP SNOW NET DDOG MRVL SMCI ARM ASML TSM SAP DELL HPQ HPE ACN FTNT ZS MSTR SGE TEAM WDAY ADSK',
    comm: 'TEF DTE ORA VIV INF RMV TTD ROKU ZG MTCH BIDU NTES TME SIRI WBD PARA FOXA CHTR LUMN GOOGL GOOG META NFLX DIS CMCSA T VZ TMUS EA TTWO RDDT SPOT SNAP PINS RBLX WBD VOD BT.A WPP ITV AUTO',
    disc: 'MC RMS KER ITX ADS PUM VOW3 BMW MBG RNO NIO PSON BRBY DASH DKNG CVNA ETSY EBAY W CHWY RCL NCLH MAR HLT YUM CMG POOL GRMN DECK CROX ONON BIRK HMC TM STLA XPEV LI AMZN TSLA HD MCD NKE SBUX LOW BKNG TJX CMG ABNB GM F RIVN LCID MELI BABA PDD JD NIO RACE LULU ORLY DPZ NXT KGF WTB IHG CCL PSN BDEV TW. BKG ENT FLTR JD.',
    stap: 'OR NESN NSRGY ABI HEIA BN CA CELH BYND MNST KDP HSY GIS K KHC STZ BF.B EL KR DG DLTR SYY TSN WMT COST PG KO PEP PM MO MDLZ CL KMB TGT ULVR DGE BATS IMB TSCO SBRY RKT ABF CCH HLN',
    hlth: 'NOVN ROG NOVO SAN.PA BAYN SIE.DE CTEC NVS SNY RHHBY ZTS BSX SYK EW IDXX DXCM HCA CNC HUM BIIB ILMN TDOC UNH JNJ LLY ABBV MRK PFE TMO ABT DHR BMY AMGN GILD ISRG CVS MDT VRTX REGN NVO HIMS MRNA BNTX AZN GSK SN. HIK CI ELV',
    fin: 'HASI ALV CS BNP GLE ISP UCG ZURN MUV2 INGA MNG STJ ICG BEZ HSX INVP PSH XYZ SQ AFRM UPST MET PNC USB TFC COF DFS ICE CME NDAQ KKR BX APO ARES BBVA SAN ING UBS DB BCS LYG JPM BAC WFC GS MS C BRK.B BRK.A BRK-B V MA AXP PYPL BLK SCHW HOOD SOFI COIN SPGI MCO CB PGR AIG HSBA BARC LLOY NWG STAN LGEN AV. PRU LSEG III ADM PHNX SDR ABDN IGG HL. NU ALL',
    indu: 'VWDRY VWS NEX SIE SIEGY AIR SAF SU DSV KNEBV ABBN SMR BWXT NNE RUN PLUG BE FLNC ARRY SHLS ITM CWR RS1 DPLM HWDN BAB IMI SPX LYFT RKLB PLUG WM RSG CSX NSC ODFL URI PWR EMR ITW PH CMI PCAR TT JCI CARR OTIS LHX TXT HII AXON BA CAT GE HON UPS UNP RTX LMT DE MMM NOC GD FDX ETN BA. RR. IAG EZJ REL EXPN CPG BNZL ITRK WEIR SMIN RTO AHT FERG MRO DAL',
    ener: 'CCJ UEC NXE DNN LEU UUUU KAP YCA ENI TTE REP EQNR GALP SHELL ENI E PBR KMI WMB ET EPD HAL BKR DVN FANG XOM CVX COP OXY SLB EOG PSX MPC BP BP. SHEL HBR TTE EQNR',
    matl: 'BAS EDV ECL APD PPG IP VMC MLM CLF AA SCCO BHP VALE LIN SHW FCX NEM DOW DD NUE RIO GLEN AAL ANTO FRES CRH MNDI SMDS JMAT CRDA ALB MP',
    real: 'UTG LMP WELL VICI AVB EQR IRM PLD AMT EQIX O SPG PSA CCI DLR LAND BLND SGRO',
    util: 'RWE VER IBE EDPR EDP ANE ELE ENEL ENGI EOAN DNNGY ORSTED BEPC BEP CWEN AY ORA GRP TRIG UKW NESF FSFL BSIF JLEN OKLO TLN VST NRG XEL ED PEG WEC EIX PCG AES NRG NEE DUK SO D AEP EXC SRE NG. SSE UU. SVT CNA CEG VST',
  };
  const STOCK = {};
  for (const [k, list] of Object.entries(S)) for (const t of list.split(' ')) STOCK[t] = k;

  // Rough illustrations of past episodes (sector peak-to-trough moves, %), not exact history.
  const SCENARIOS = [
    { id: 'gfc', name: '2008 financial crisis', note: 'Banks and property led a broad crash; government bonds rose.',
      s: { tech: -50, comm: -45, disc: -55, stap: -30, hlth: -35, fin: -75, indu: -60, ener: -55, matl: -60, real: -70, util: -40, bond: 8, gold: 5, cash: 0 } },
    { id: 'covid', name: '2020 Covid crash', note: 'A fast, broad fall over about five weeks, hardest in energy and travel.',
      s: { tech: -30, comm: -28, disc: -35, stap: -23, hlth: -28, fin: -42, indu: -42, ener: -55, matl: -36, real: -40, util: -35, bond: 2, gold: -3, cash: 0 } },
    { id: 'rates', name: '2022 inflation and rate shock', note: 'Rising rates hit growth stocks and bonds together; energy soared.',
      s: { tech: -30, comm: -40, disc: -38, stap: -5, hlth: -8, fin: -15, indu: -10, ener: 55, matl: -15, real: -30, util: -2, bond: -17, gold: -2, cash: 1 } },
    { id: 'dotcom', name: 'Dot-com bust (2000 to 2002)', note: 'Tech and telecoms collapsed over two years; value sectors held up.',
      s: { tech: -80, comm: -70, disc: -35, stap: -5, hlth: -25, fin: -20, indu: -35, ener: -20, matl: -15, real: 10, util: -50, bond: 20, gold: 10, cash: 3 } },
    { id: 'ai', name: 'AI boom unwinds (hypothetical)', note: 'Imagined: AI spending disappoints and the most crowded trades fall hardest.',
      s: { tech: -45, comm: -35, disc: -25, stap: -5, hlth: -8, fin: -15, indu: -15, ener: -10, matl: -12, real: -10, util: -20, bond: 5, gold: 8, cash: 0 } },
    { id: 'stag', name: 'Oil shock and stagflation (hypothetical)', note: 'Imagined: an energy-price spike with sticky inflation, like the 1970s.',
      s: { tech: -40, comm: -30, disc: -40, stap: -15, hlth: -15, fin: -30, indu: -30, ener: 40, matl: 5, real: -30, util: -15, bond: -15, gold: 40, cash: 0 } },
  ];

  // Largest companies in each index (approximate % of the index, late 2026). Used to find the same company
  // held directly and through funds. Only the biggest names are listed, so true overlap is a little higher.
  const TOP = {
    sp500:   { NVDA: 7.5, MSFT: 6.5, AAPL: 6.5, AMZN: 4, GOOGL: 4, META: 2.8, AVGO: 2.6, TSLA: 2, 'BRK.B': 1.6, JPM: 1.5, LLY: 1.3, V: 1, NFLX: .9, XOM: .9, ORCL: .8 },
    ndx:     { NVDA: 9.5, MSFT: 8.5, AAPL: 8.5, AMZN: 5.5, AVGO: 5, GOOGL: 6, META: 3.5, TSLA: 3, NFLX: 2.5, COST: 2.3, PLTR: 2, AMD: 1.6 },
    acwi:    { NVDA: 4.8, AAPL: 4.2, MSFT: 4, AMZN: 2.5, GOOGL: 2.6, META: 1.7, AVGO: 1.6, TSLA: 1.2, TSM: 1.2, JPM: .9, LLY: .8, 'BRK.B': .8 },
    world:   { NVDA: 5.3, AAPL: 4.6, MSFT: 4.4, AMZN: 2.8, GOOGL: 2.9, META: 1.9, AVGO: 1.8, TSLA: 1.4, JPM: 1, LLY: .9, 'BRK.B': .9 },
    ftse100: { AZN: 8.5, HSBA: 8, SHEL: 7.5, ULVR: 5, REL: 3, RIO: 3, BATS: 3, BP: 3, LSEG: 2.5, GSK: 2.5, BARC: 2, RR: 2.5 },
    em:      { TSM: 10, TCEHY: 4.5, SMSN: 3.5, BABA: 2.5, HDB: 1.3, RELIANCE: 1.2 },
    europe:  { ASML: 3.5, SAP: 2.3, NESN: 2, NOVO: 2, ROG: 1.8, AZN: 1.8, NOVN: 1.8, SHEL: 1.6, HSBA: 1.6, MC: 1.2 },
    japan:   { TM: 4.5, SONY: 3, MUFG: 3, HTHIY: 2.5, MTU: 1.5 }
  };
  // Other tickers and listings for the same company
  const ALIAS = { GOOG: 'GOOGL', 'BRK B': 'BRK.B', BRKB: 'BRK.B', 'BRK-B': 'BRK.B', TSMC: 'TSM', '2330': 'TSM', NOVOB: 'NOVO', 'NOVO-B': 'NOVO', NVO: 'NOVO', SHELL: 'SHEL', ASMLA: 'ASML', '7203': 'TM', TOYOTA: 'TM', '6758': 'SONY', SONYY: 'SONY', '0700': 'TCEHY', '005930': 'SMSN', '9988': 'BABA', HSBC: 'HSBA', AZNL: 'AZN', ULVRL: 'ULVR', UL: 'ULVR', BTI: 'BATS', GSKL: 'GSK', RIOL: 'RIO' };
  const NAMES = { NVDA: 'Nvidia', MSFT: 'Microsoft', AAPL: 'Apple', AMZN: 'Amazon', GOOGL: 'Alphabet (Google)', META: 'Meta', AVGO: 'Broadcom', TSLA: 'Tesla', 'BRK.B': 'Berkshire Hathaway', JPM: 'JPMorgan', LLY: 'Eli Lilly', V: 'Visa', NFLX: 'Netflix', XOM: 'Exxon Mobil', ORCL: 'Oracle', COST: 'Costco', PLTR: 'Palantir', AMD: 'AMD', TSM: 'TSMC', AZN: 'AstraZeneca', HSBA: 'HSBC', SHEL: 'Shell', ULVR: 'Unilever', REL: 'RELX', RIO: 'Rio Tinto', BATS: 'British American Tobacco', BP: 'BP', LSEG: 'London Stock Exchange Group', GSK: 'GSK', BARC: 'Barclays', RR: 'Rolls-Royce', TCEHY: 'Tencent', SMSN: 'Samsung', BABA: 'Alibaba', HDB: 'HDFC Bank', RELIANCE: 'Reliance', ASML: 'ASML', SAP: 'SAP', NESN: 'Nestlé', NOVO: 'Novo Nordisk', ROG: 'Roche', NOVN: 'Novartis', MC: 'LVMH', TM: 'Toyota', SONY: 'Sony', MUFG: 'Mitsubishi UFJ', HTHIY: 'Hitachi', MTU: 'Mitsubishi UFJ' };

  // Where each index's companies are based (approximate % of the index, late 2026). 'XX' is everywhere else.
  const COUNTRY = {
    sp500:   { US: 100 },
    ndx:     { US: 97, NL: 1, GB: 1, XX: 1 },
    ftse100: { GB: 100 }, ftse250: { GB: 100 },
    acwi:    { US: 64, JP: 5, GB: 3.3, CN: 3, CA: 2.8, FR: 2.3, TW: 2.2, CH: 2, DE: 2.1, IN: 1.7, AU: 1.6, KR: 1.3, NL: 1.1, ES: .8, SE: .8, IT: .7, DK: .5, BR: .5, XX: 4.3 },
    world:   { US: 71, JP: 5.4, GB: 3.4, CA: 3, FR: 2.6, DE: 2.4, CH: 2.2, AU: 1.6, NL: 1.2, ES: .9, SE: .9, IT: .8, DK: .6, XX: 4 },
    em:      { CN: 26, TW: 20, IN: 17, KR: 11, BR: 4, SA: 3.5, ZA: 3, MX: 2, XX: 13.5 },
    japan:   { JP: 100 },
    europe:  { GB: 22, FR: 15, DE: 14, CH: 14, NL: 7, SE: 5, IT: 5, ES: 5, DK: 4, XX: 9 },
    nuclear: { US: 50, CA: 20, JP: 8, KR: 7, KZ: 4, FR: 3, XX: 8 },
    clean:   { US: 40, ES: 10, DK: 8, CN: 8, IN: 5, DE: 5, XX: 24 },
    infra:   { US: 55, CA: 10, ES: 7, AU: 6, FR: 5, GB: 5, XX: 12 },
  };
  // Home country of common non-US shares (everything else in STOCK is treated as US)
  const HOME = {
    GB: 'ITV AUTO VOD BT.A WPP PSON BRBY NXT KGF WTB IHG CCL PSN BDEV TW. BKG ENT FLTR JD. ULVR DGE BATS IMB TSCO SBRY RKT ABF CCH HLN AZN GSK SN. HIK MNG STJ ICG BEZ HSX INVP PSH HSBA BARC LLOY NWG STAN LGEN AV. PRU LSEG III ADM PHNX SDR ABDN IGG HL. ITM CWR DPLM HWDN BAB IMI RR. IAG EZJ REL EXPN CPG BNZL ITRK WEIR SMIN RTO AHT BP. SHEL HBR RIO GLEN AAL ANTO FRES MNDI SMDS JMAT CRDA LAND BLND SGRO UTG LMP NG. SSE UU. SVT CNA GRP TRIG UKW NESF FSFL BSIF JLEN SGE BA. RMV INF BP',
    DE: 'SAP IFX ADS PUM VOW3 BMW MBG BAYN SIE SIE.DE SIEGY ALV MUV2 DB DTE BAS EOAN RWE RHM', FR: 'STMPA CAP DSY MC RMS KER RNO AIR SAF SU BNP GLE ENGI TTE OR BN CA ORA VIV EDV SAN.PA',
    NL: 'ADYEN ASML INGA ABN HEIA PHIA STLA ING', ES: 'ITX BBVA SAN IBE REP ELE ANE TEF', IT: 'ISP UCG ENI E ENEL RACE', CH: 'NESN NSRGY NOVN NVS ROG RHHBY UBS CS ZURN ABBN',
    DK: 'NOVO NVO VWS VWDRY ORSTED DNNGY DSV', FI: 'NOKIA KNEBV', SE: 'ERIC', AT: 'VER', PT: 'EDP EDPR GALP', NO: 'EQNR', BE: 'ABI',
    JP: 'TM HMC SONY', CN: 'BABA PDD JD NIO XPEV LI BIDU NTES TME', TW: 'TSM', KR: 'SMSN', IN: 'INFY WIT HDB', BR: 'VALE PBR',
    CA: 'SHOP CCJ NXE DNN BEP BEPC CNQ SU.TO RY TD ENB CP CNR BN BAM', AU: 'BHP', KZ: 'KAP',
  };
  return { SECTORS, INDEX, FUNDS, STOCK, SCENARIOS, TOP, ALIAS, NAMES, COUNTRY, HOME };
})();
