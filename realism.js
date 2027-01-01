/**
 * realism.js: every tunable that shapes how the simulated traffic looks.
 *
 * Edit this file and restart (`npm start`) to apply. The values under DEFAULTS
 * are starting points for the settings panel; once you change one in the panel,
 * the saved value in data/state.json wins until you press "Reset to defaults".
 *
 * Everywhere below, `weight` is relative. Weights do not need to add up to
 * 100: an entry with weight 20 is picked twice as often as one with weight 10.
 */

// ---------------------------------------------------------------------------
// Settings panel defaults
// ---------------------------------------------------------------------------
export const DEFAULTS = {
  target: 80, // concurrent visitors to hover around
  speed: 1, // 2 = everything happens twice as fast
  dwellMinSec: 10, // shortest visit
  dwellMaxSec: 240, // longest visit
  // Relative share of visitors per region. Keys must match REGIONS below.
  geoWeights: {
    northAmerica: 34,
    europe: 30,
    asia: 20,
    southAmerica: 7,
    middleEast: 3,
    africa: 3,
    oceania: 3,
  },
};

// ---------------------------------------------------------------------------
// Arrival and departure behaviour
// ---------------------------------------------------------------------------
export const BEHAVIOUR = {
  // Shape of visit lengths. 1 = every length equally likely. Higher values
  // mean more short visits with a long tail, which is what real sites see.
  dwellSkew: 2,

  // How hard the arrival rate leans back toward the target when the count
  // drifts away from it. 0 = no correction, 3 = tight.
  pull: 1.5,

  // Ceiling on the arrival rate, as a multiple of normal. This is what makes
  // a cold start or a raised target ramp up instead of jumping.
  maxRamp: 2.5,

  // Slow random drift of the level the count hovers around.
  driftAmount: 0.06, // typical size, as a share of the target
  driftMinutes: 3, // how long a drift lasts

  // The "here now" figure is the average count over this many real seconds.
  // Longer is calmer but trails further behind. 0 shows the exact count.
  countAverageSec: 10,

  // How much the hour of day moves the target. 0.2 = up to 20% either way.
  dailySwing: 0.2,

  // Share of visitors who are someone coming back (same IP, city, browser).
  returningShare: 0.02,
  // An IP is not generated again until this many others have been used.
  ipCooldown: 20000,

  // Browsing inside a visit.
  secondsPerPage: 45, // average time before moving to another page
  maxPages: 6,
  scrollsPerPage: [1, 4], // fewest and most scrolls on each page

  // On a first run, start "visits today" at what this traffic level would have
  // produced since midnight. Set to false to start from zero.
  seedTotalFromMidnight: true,
};

// Activity by local hour, midnight first. -1 is the quietest point of the day,
// 1 the busiest. Scaled by dailySwing above.
export const HOURLY_SHAPE = [
  -0.6, -0.8, -0.9, -1.0, -1.0, -0.9, -0.6, -0.2, 0.2, 0.5, 0.7, 0.8,
  0.7, 0.8, 0.9, 0.9, 0.8, 0.6, 0.6, 0.8, 1.0, 0.8, 0.3, -0.2,
];

// ---------------------------------------------------------------------------
// Session log
// ---------------------------------------------------------------------------
export const LOG = {
  maxSessions: 5000, // finished sessions kept on disk and in memory
  saveEverySec: 5, // how often live state is written to disk
};

// ---------------------------------------------------------------------------
// Pages. `landing` is the weight as a first page, `next` as a later one.
// ---------------------------------------------------------------------------
export const PAGES = [
  { path: '/', landing: 40, next: 10 },
  { path: '/pricing', landing: 10, next: 22 },
  { path: '/features', landing: 9, next: 18 },
  { path: '/blog', landing: 5, next: 8 },
  { path: '/blog/getting-started', landing: 12, next: 5 },
  { path: '/blog/release-notes', landing: 6, next: 4 },
  { path: '/docs', landing: 8, next: 12 },
  { path: '/docs/install', landing: 6, next: 9 },
  { path: '/about', landing: 2, next: 6 },
  { path: '/contact', landing: 2, next: 6 },
];

// ---------------------------------------------------------------------------
// Referrers. An empty url means the visitor typed the address or used a
// bookmark.
// ---------------------------------------------------------------------------
export const REFERRERS = [
  { label: 'Google', url: 'https://www.google.com/', weight: 40 },
  { label: 'Direct', url: '', weight: 28 },
  { label: 'Bing', url: 'https://www.bing.com/', weight: 5 },
  { label: 'DuckDuckGo', url: 'https://duckduckgo.com/', weight: 3 },
  { label: 'Facebook', url: 'https://l.facebook.com/', weight: 5 },
  { label: 'Instagram', url: 'https://l.instagram.com/', weight: 5 },
  { label: 'X', url: 'https://t.co/', weight: 4 },
  { label: 'LinkedIn', url: 'https://www.linkedin.com/', weight: 4 },
  { label: 'Reddit', url: 'https://www.reddit.com/', weight: 4 },
  { label: 'YouTube', url: 'https://www.youtube.com/', weight: 2 },
];

// ---------------------------------------------------------------------------
// Browsers. {v} is replaced by one of `versions`. Browser versions age, so
// bump these lists now and then.
// ---------------------------------------------------------------------------
const CHROME = ['142', '143', '144'];
const FIREFOX = ['145', '146', '147'];
const SAFARI = ['18.6', '26.1', '26.2'];

export const USER_AGENTS = [
  {
    label: 'Chrome {v} on Windows', device: 'desktop', weight: 30, versions: CHROME,
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{v}.0.0.0 Safari/537.36',
  },
  {
    label: 'Chrome {v} on macOS', device: 'desktop', weight: 10, versions: CHROME,
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{v}.0.0.0 Safari/537.36',
  },
  {
    label: 'Chrome {v} on Linux', device: 'desktop', weight: 2, versions: CHROME,
    ua: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{v}.0.0.0 Safari/537.36',
  },
  {
    label: 'Chrome {v} on Android', device: 'mobile', weight: 24, versions: CHROME,
    ua: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{v}.0.0.0 Mobile Safari/537.36',
  },
  {
    label: 'Safari {v} on iPhone', device: 'mobile', weight: 18, versions: SAFARI,
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/{v} Mobile/15E148 Safari/604.1',
  },
  {
    label: 'Safari {v} on macOS', device: 'desktop', weight: 6, versions: SAFARI,
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/{v} Safari/605.1.15',
  },
  {
    label: 'Edge {v} on Windows', device: 'desktop', weight: 7, versions: CHROME,
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{v}.0.0.0 Safari/537.36 Edg/{v}.0.0.0',
  },
  {
    label: 'Firefox {v} on Windows', device: 'desktop', weight: 3, versions: FIREFOX,
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:{v}.0) Gecko/20100101 Firefox/{v}.0',
  },
  {
    label: 'Firefox {v} on Linux', device: 'desktop', weight: 1, versions: FIREFOX,
    ua: 'Mozilla/5.0 (X11; Linux x86_64; rv:{v}.0) Gecko/20100101 Firefox/{v}.0',
  },
];

// ---------------------------------------------------------------------------
// Places and IP pool.
//
// `ips` lists the first two octets an address in that country can start with;
// the last two are random. The prefixes are rough approximations of where
// consumer ranges sit, not a geolocation database, and nothing is ever sent to
// these addresses.
//
// Cities are [name, latitude, longitude, weight]. These are the cities' real
// coordinates, and a visitor's pin goes exactly there. `npm test` checks that
// each one falls inside its country.
// ---------------------------------------------------------------------------
export const REGIONS = {
  northAmerica: {
    label: 'North America',
    countries: [
      {
        name: 'United States', weight: 80,
        ips: ['24.5', '24.18', '67.160', '68.40', '71.190', '73.15', '73.92', '73.202', '76.102', '98.207', '99.8', '107.130', '108.21', '172.58', '174.192'],
        cities: [
          ['New York', 40.71, -74.01, 12], ['Los Angeles', 34.05, -118.24, 10], ['Chicago', 41.88, -87.63, 7],
          ['Houston', 29.76, -95.37, 5], ['Dallas', 32.78, -96.8, 5], ['Atlanta', 33.75, -84.39, 5],
          ['Seattle', 47.61, -122.33, 4], ['San Francisco', 37.77, -122.42, 5], ['Denver', 39.74, -104.99, 3],
          ['Miami', 25.76, -80.19, 4], ['Boston', 42.36, -71.06, 4], ['Phoenix', 33.45, -112.07, 3],
          ['Minneapolis', 44.98, -93.27, 2], ['Columbus', 39.96, -83.0, 2],
        ],
      },
      {
        name: 'Canada', weight: 13,
        ips: ['70.26', '99.231', '142.113', '174.89', '184.147'],
        cities: [['Toronto', 43.65, -79.38, 6], ['Montreal', 45.5, -73.57, 4], ['Vancouver', 49.28, -123.12, 3], ['Calgary', 51.04, -114.07, 2]],
      },
      {
        name: 'Mexico', weight: 7,
        ips: ['187.190', '189.146', '189.203', '201.141'],
        cities: [['Mexico City', 19.43, -99.13, 6], ['Guadalajara', 20.66, -103.35, 2], ['Monterrey', 25.69, -100.32, 2]],
      },
    ],
  },
  europe: {
    label: 'Europe',
    countries: [
      {
        name: 'United Kingdom', weight: 20,
        ips: ['81.132', '81.151', '82.13', '86.134', '86.169', '90.196'],
        cities: [['London', 51.51, -0.13, 9], ['Manchester', 53.48, -2.24, 3], ['Birmingham', 52.49, -1.89, 2], ['Glasgow', 55.86, -4.25, 2]],
      },
      {
        name: 'Germany', weight: 18,
        ips: ['79.204', '79.232', '84.146', '84.170', '91.12', '91.45'],
        cities: [['Berlin', 52.52, 13.4, 5], ['Munich', 48.14, 11.58, 4], ['Hamburg', 53.55, 9.99, 3], ['Frankfurt', 50.11, 8.68, 3], ['Cologne', 50.94, 6.96, 2]],
      },
      {
        name: 'France', weight: 14,
        ips: ['78.193', '82.65', '86.195', '90.22', '90.63'],
        cities: [['Paris', 48.86, 2.35, 8], ['Lyon', 45.76, 4.84, 3], ['Marseille', 43.3, 5.37, 2], ['Toulouse', 43.6, 1.44, 2]],
      },
      {
        name: 'Spain', weight: 9,
        ips: ['79.148', '83.45', '88.7', '88.18'],
        cities: [['Madrid', 40.42, -3.7, 5], ['Barcelona', 41.39, 2.17, 4], ['Valencia', 39.47, -0.38, 2]],
      },
      {
        name: 'Italy', weight: 9,
        ips: ['79.20', '87.8', '87.17', '95.235'],
        cities: [['Rome', 41.9, 12.5, 4], ['Milan', 45.46, 9.19, 4], ['Naples', 40.85, 14.27, 2]],
      },
      {
        name: 'Netherlands', weight: 8,
        ips: ['77.168', '84.83', '86.87'],
        cities: [['Amsterdam', 52.37, 4.9, 5], ['Rotterdam', 51.92, 4.48, 3]],
      },
      {
        name: 'Poland', weight: 8,
        ips: ['79.186', '83.9', '83.23'],
        cities: [['Warsaw', 52.23, 21.01, 5], ['Krakow', 50.06, 19.94, 3], ['Wroclaw', 51.11, 17.03, 2]],
      },
      {
        name: 'Sweden', weight: 5,
        ips: ['78.68', '78.72', '90.227'],
        cities: [['Stockholm', 59.33, 18.07, 5], ['Gothenburg', 57.71, 11.97, 2]],
      },
      {
        name: 'Portugal', weight: 4,
        ips: ['85.241', '85.243', '188.81'],
        cities: [['Lisbon', 38.72, -9.14, 4], ['Porto', 41.15, -8.61, 2]],
      },
      {
        name: 'Romania', weight: 5,
        ips: ['79.112', '86.120', '86.124'],
        cities: [['Bucharest', 44.43, 26.1, 4], ['Cluj-Napoca', 46.77, 23.6, 2]],
      },
    ],
  },
  asia: {
    label: 'Asia',
    countries: [
      {
        name: 'India', weight: 32,
        ips: ['49.36', '49.43', '106.195', '106.208', '117.198', '117.213'],
        cities: [['Mumbai', 19.08, 72.88, 5], ['Delhi', 28.61, 77.21, 5], ['Bengaluru', 12.97, 77.59, 5], ['Hyderabad', 17.39, 78.49, 3], ['Chennai', 13.08, 80.27, 3], ['Kolkata', 22.57, 88.36, 2]],
      },
      {
        name: 'Japan', weight: 16,
        ips: ['126.23', '126.77', '126.140', '153.174', '153.205'],
        cities: [['Tokyo', 35.68, 139.69, 7], ['Osaka', 34.69, 135.5, 4], ['Fukuoka', 33.59, 130.4, 2], ['Sapporo', 43.06, 141.35, 1]],
      },
      {
        name: 'Indonesia', weight: 12,
        ips: ['36.72', '36.81', '125.163', '125.166'],
        cities: [['Jakarta', -6.21, 106.85, 6], ['Surabaya', -7.26, 112.75, 2], ['Bandung', -6.92, 107.61, 2]],
      },
      {
        name: 'South Korea', weight: 9,
        ips: ['121.134', '121.165', '175.193', '175.208'],
        cities: [['Seoul', 37.57, 126.98, 6], ['Busan', 35.18, 129.08, 2]],
      },
      {
        name: 'Philippines', weight: 9,
        ips: ['49.145', '112.198', '120.28'],
        cities: [['Manila', 14.6, 120.98, 5], ['Cebu City', 10.32, 123.89, 2]],
      },
      {
        name: 'Vietnam', weight: 9,
        ips: ['14.161', '14.177', '113.161', '113.176'],
        cities: [['Ho Chi Minh City', 10.82, 106.63, 4], ['Hanoi', 21.03, 105.85, 4]],
      },
      {
        name: 'Singapore', weight: 6,
        ips: ['116.86', '119.74', '175.156'],
        cities: [['Singapore', 1.35, 103.82, 1]],
      },
      {
        name: 'Thailand', weight: 7,
        ips: ['49.228', '110.168', '171.97'],
        cities: [['Bangkok', 13.76, 100.5, 5], ['Chiang Mai', 18.79, 98.98, 1]],
      },
    ],
  },
  southAmerica: {
    label: 'South America',
    countries: [
      {
        name: 'Brazil', weight: 58,
        ips: ['177.32', '177.81', '179.98', '179.211', '189.40', '201.17'],
        cities: [['Sao Paulo', -23.55, -46.63, 7], ['Rio de Janeiro', -22.91, -43.17, 4], ['Belo Horizonte', -19.92, -43.94, 2], ['Recife', -8.05, -34.88, 2], ['Porto Alegre', -30.03, -51.22, 2]],
      },
      {
        name: 'Argentina', weight: 17,
        ips: ['181.29', '181.46', '190.18'],
        cities: [['Buenos Aires', -34.6, -58.38, 6], ['Cordoba', -31.42, -64.18, 2]],
      },
      {
        name: 'Colombia', weight: 14,
        ips: ['181.51', '181.58', '190.27'],
        cities: [['Bogota', 4.71, -74.07, 5], ['Medellin', 6.24, -75.58, 3]],
      },
      {
        name: 'Chile', weight: 11,
        ips: ['186.105', '190.161', '190.163'],
        cities: [['Santiago', -33.45, -70.67, 1]],
      },
    ],
  },
  middleEast: {
    label: 'Middle East',
    countries: [
      {
        name: 'Turkey', weight: 40,
        ips: ['78.171', '78.186', '85.99', '88.236'],
        cities: [['Istanbul', 41.01, 28.98, 6], ['Ankara', 39.93, 32.86, 3], ['Izmir', 38.42, 27.14, 2]],
      },
      {
        name: 'United Arab Emirates', weight: 22,
        ips: ['5.30', '86.96', '94.200'],
        cities: [['Dubai', 25.2, 55.27, 4], ['Abu Dhabi', 24.45, 54.38, 2]],
      },
      {
        name: 'Saudi Arabia', weight: 20,
        ips: ['95.185', '188.49', '188.54'],
        cities: [['Riyadh', 24.71, 46.68, 4], ['Jeddah', 21.49, 39.19, 3]],
      },
      {
        name: 'Israel', weight: 18,
        ips: ['79.177', '84.228', '109.65'],
        cities: [['Tel Aviv', 32.09, 34.78, 4], ['Haifa', 32.79, 34.99, 1]],
      },
    ],
  },
  africa: {
    label: 'Africa',
    countries: [
      {
        name: 'South Africa', weight: 34,
        ips: ['41.13', '105.224', '105.245'],
        cities: [['Johannesburg', -26.2, 28.05, 5], ['Cape Town', -33.92, 18.42, 4], ['Durban', -29.86, 31.02, 2]],
      },
      {
        name: 'Nigeria', weight: 26,
        ips: ['102.89', '105.112', '197.210'],
        cities: [['Lagos', 6.52, 3.38, 5], ['Abuja', 9.08, 7.4, 2]],
      },
      {
        name: 'Egypt', weight: 22,
        ips: ['41.34', '156.204', '197.37'],
        cities: [['Cairo', 30.04, 31.24, 5], ['Alexandria', 31.2, 29.92, 2]],
      },
      {
        name: 'Kenya', weight: 18,
        ips: ['41.80', '105.163', '197.136'],
        cities: [['Nairobi', -1.29, 36.82, 1]],
      },
    ],
  },
  oceania: {
    label: 'Oceania',
    countries: [
      {
        name: 'Australia', weight: 82,
        ips: ['1.120', '101.164', '101.180', '124.181'],
        cities: [['Sydney', -33.87, 151.21, 6], ['Melbourne', -37.81, 144.96, 5], ['Brisbane', -27.47, 153.03, 3], ['Perth', -31.95, 115.86, 2], ['Adelaide', -34.93, 138.6, 1]],
      },
      {
        name: 'New Zealand', weight: 18,
        ips: ['118.92', '122.56', '122.58'],
        cities: [['Auckland', -36.85, 174.76, 4], ['Wellington', -41.29, 174.78, 2]],
      },
    ],
  },
};
