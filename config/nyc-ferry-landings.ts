/**
 * NYC Ferry landings and route colors from the committed Connexionz GTFS.
 * Kept compact so the client does not import the full schedule bundle.
 */
export type NycFerryLanding = {
  stopId: string;
  localStopId: string;
  name: string;
  shortName: string;
  lat: number;
  lon: number;
};

export type NycFerryRoute = {
  routeId: string;
  shortName: string;
  longName: string;
  color: string;
  textColor: string;
};

export const NYCFERRY_LANDINGS: readonly NycFerryLanding[] = [
  {
    "stopId": "nycf:4",
    "localStopId": "4",
    "name": "Hunters Point South",
    "shortName": "Hunters Point South",
    "lat": 40.741838,
    "lon": -73.961322
  },
  {
    "stopId": "nycf:8",
    "localStopId": "8",
    "name": "South Williamsburg",
    "shortName": "South Williamsburg",
    "lat": 40.708743,
    "lon": -73.970224
  },
  {
    "stopId": "nycf:11",
    "localStopId": "11",
    "name": "Atlantic Ave/BBP Pier 6",
    "shortName": "Atlantic Ave/BBP Pier 6",
    "lat": 40.692315,
    "lon": -74.002073
  },
  {
    "stopId": "nycf:16",
    "localStopId": "16",
    "name": "Beach Channel Dr/Beach 108th Street",
    "shortName": "Beach Channel Dr/Beach 108th Street",
    "lat": 40.583846,
    "lon": -73.831658
  },
  {
    "stopId": "nycf:17",
    "localStopId": "17",
    "name": "East 34th Street",
    "shortName": "East 34th Street",
    "lat": 40.743912,
    "lon": -73.970731
  },
  {
    "stopId": "nycf:18",
    "localStopId": "18",
    "name": "Greenpoint",
    "shortName": "Greenpoint",
    "lat": 40.731365,
    "lon": -73.963617
  },
  {
    "stopId": "nycf:19",
    "localStopId": "19",
    "name": "North Williamsburg",
    "shortName": "North Williamsburg",
    "lat": 40.720838,
    "lon": -73.964902
  },
  {
    "stopId": "nycf:20",
    "localStopId": "20",
    "name": "Dumbo/Fulton Ferry",
    "shortName": "Dumbo/Fulton Ferry",
    "lat": 40.703652,
    "lon": -73.995671
  },
  {
    "stopId": "nycf:23",
    "localStopId": "23",
    "name": "Bay Ridge",
    "shortName": "Bay Ridge",
    "lat": 40.639858,
    "lon": -74.03813
  },
  {
    "stopId": "nycf:24",
    "localStopId": "24",
    "name": "Red Hook/Atlantic Basin",
    "shortName": "Red Hook/Atlantic Basin",
    "lat": 40.680957,
    "lon": -74.013358
  },
  {
    "stopId": "nycf:25",
    "localStopId": "25",
    "name": "Roosevelt Island",
    "shortName": "Roosevelt Island",
    "lat": 40.756811,
    "lon": -73.952482
  },
  {
    "stopId": "nycf:37",
    "localStopId": "37",
    "name": "Beach Channel Dr/Beach 54th Street",
    "shortName": "Beach Channel Dr/Beach 54th Street",
    "lat": 40.59513,
    "lon": -73.78496
  },
  {
    "stopId": "nycf:39",
    "localStopId": "39",
    "name": "Rockaway Beach Boulevard & Beach 86th Street",
    "shortName": "Rockaway Beach Boulevard & Beach 86th Street",
    "lat": 40.58763,
    "lon": -73.81118
  },
  {
    "stopId": "nycf:43",
    "localStopId": "43",
    "name": "Rockaway Beach Boulevard & Beach 86th Street",
    "shortName": "Rockaway Beach Boulevard & Beach 86th Street",
    "lat": 40.587523,
    "lon": -73.811179
  },
  {
    "stopId": "nycf:45",
    "localStopId": "45",
    "name": "Beach Channel Dr/Beach 54th Street",
    "shortName": "Beach Channel Dr/Beach 54th Street",
    "lat": 40.595027,
    "lon": -73.784696
  },
  {
    "stopId": "nycf:46",
    "localStopId": "46",
    "name": "Beach Channel Dr/Beach 41st Street",
    "shortName": "Beach Channel Dr/Beach 41st Street",
    "lat": 40.595763,
    "lon": -73.772531
  },
  {
    "stopId": "nycf:48",
    "localStopId": "48",
    "name": "Rockaway Point Boulevard & Beach 169th Street",
    "shortName": "Rockaway Point Boulevard & Beach 169th Street",
    "lat": 40.567088,
    "lon": -73.882577
  },
  {
    "stopId": "nycf:49",
    "localStopId": "49",
    "name": "Jacob Riis Park Road/Bath House",
    "shortName": "Jacob Riis Park Road/Bath House",
    "lat": 40.566157,
    "lon": -73.872477
  },
  {
    "stopId": "nycf:50",
    "localStopId": "50",
    "name": "Rockaway Beach Boulevard & Beach 149th Street",
    "shortName": "Rockaway Beach Boulevard & Beach 149th Street",
    "lat": 40.569455,
    "lon": -73.863687
  },
  {
    "stopId": "nycf:51",
    "localStopId": "51",
    "name": "Rockaway Beach Boulevard & Beach 135th Street",
    "shortName": "Rockaway Beach Boulevard & Beach 135th Street",
    "lat": 40.573903,
    "lon": -73.852874
  },
  {
    "stopId": "nycf:52",
    "localStopId": "52",
    "name": "Rockaway Beach Boulevard & Beach 127th Street",
    "shortName": "Rockaway Beach Boulevard & Beach 127th Street",
    "lat": 40.576762,
    "lon": -73.8459
  },
  {
    "stopId": "nycf:55",
    "localStopId": "55",
    "name": "Rockaway Beach Boulevard & Beach 118th Street",
    "shortName": "Rockaway Beach Boulevard & Beach 118th Street",
    "lat": 40.579197,
    "lon": -73.839208
  },
  {
    "stopId": "nycf:56",
    "localStopId": "56",
    "name": "Rockaway Beach Boulevard & Beach 127th Street",
    "shortName": "Rockaway Beach Boulevard & Beach 127th Street",
    "lat": 40.576892,
    "lon": -73.845939
  },
  {
    "stopId": "nycf:57",
    "localStopId": "57",
    "name": "Rockaway Beach Boulevard & Beach 135th Street",
    "shortName": "Rockaway Beach Boulevard & Beach 135th Street",
    "lat": 40.574118,
    "lon": -73.85272
  },
  {
    "stopId": "nycf:58",
    "localStopId": "58",
    "name": "Rockaway Beach Boulevard & Beach 149th Street",
    "shortName": "Rockaway Beach Boulevard & Beach 149th Street",
    "lat": 40.569306,
    "lon": -73.864512
  },
  {
    "stopId": "nycf:61",
    "localStopId": "61",
    "name": "Beach Channel Dr/Beach 41st Street",
    "shortName": "Beach Channel Dr/Beach 41st Street",
    "lat": 40.595872,
    "lon": -73.772849
  },
  {
    "stopId": "nycf:62",
    "localStopId": "62",
    "name": "Beach Channel Dr/Beach 36th Street",
    "shortName": "Beach Channel Dr/Beach 36th Street",
    "lat": 40.596245,
    "lon": -73.76914
  },
  {
    "stopId": "nycf:65",
    "localStopId": "65",
    "name": "Governors Island",
    "shortName": "Governors Island",
    "lat": 40.691412,
    "lon": -74.012327
  },
  {
    "stopId": "nycf:87",
    "localStopId": "87",
    "name": "Wall St/Pier 11",
    "shortName": "Wall St/Pier 11",
    "lat": 40.703161,
    "lon": -74.006144
  },
  {
    "stopId": "nycf:88",
    "localStopId": "88",
    "name": "Rockaway",
    "shortName": "Rockaway",
    "lat": 40.584228,
    "lon": -73.831596
  },
  {
    "stopId": "nycf:89",
    "localStopId": "89",
    "name": "Astoria",
    "shortName": "Astoria",
    "lat": 40.77172,
    "lon": -73.935714
  },
  {
    "stopId": "nycf:90",
    "localStopId": "90",
    "name": "Long Island City",
    "shortName": "Long Island City",
    "lat": 40.74842,
    "lon": -73.957725
  },
  {
    "stopId": "nycf:103",
    "localStopId": "103",
    "name": "Rockaway Beach Boulevard & Beach 67th Street",
    "shortName": "Rockaway Beach Boulevard & Beach 67th Street",
    "lat": 40.590691,
    "lon": -73.79631
  },
  {
    "stopId": "nycf:104",
    "localStopId": "104",
    "name": "Rockaway Beach Boulevard & Beach 96th Street",
    "shortName": "Rockaway Beach Boulevard & Beach 96th Street",
    "lat": 40.585406,
    "lon": -73.817963
  },
  {
    "stopId": "nycf:105",
    "localStopId": "105",
    "name": "Rockaway Beach Boulevard & Beach 77th Street",
    "shortName": "Rockaway Beach Boulevard & Beach 77th Street",
    "lat": 40.588359,
    "lon": -73.804725
  },
  {
    "stopId": "nycf:112",
    "localStopId": "112",
    "name": "Soundview",
    "shortName": "Soundview",
    "lat": 40.804202,
    "lon": -73.848703
  },
  {
    "stopId": "nycf:113",
    "localStopId": "113",
    "name": "East 90th St",
    "shortName": "East 90th St",
    "lat": 40.777475,
    "lon": -73.942172
  },
  {
    "stopId": "nycf:114",
    "localStopId": "114",
    "name": "Stuyvesant Cove",
    "shortName": "Stuyvesant Cove",
    "lat": 40.731979,
    "lon": -73.972922
  },
  {
    "stopId": "nycf:115",
    "localStopId": "115",
    "name": "Corlears Hook",
    "shortName": "Corlears Hook",
    "lat": 40.710159,
    "lon": -73.979244
  },
  {
    "stopId": "nycf:118",
    "localStopId": "118",
    "name": "Sunset Park/BAT",
    "shortName": "Sunset Park/BAT",
    "lat": 40.646276,
    "lon": -74.026436
  },
  {
    "stopId": "nycf:120",
    "localStopId": "120",
    "name": "Brooklyn Navy Yard",
    "shortName": "Brooklyn Navy Yard",
    "lat": 40.701792,
    "lon": -73.973576
  },
  {
    "stopId": "nycf:136",
    "localStopId": "136",
    "name": "Battery Park City/Vesey St.",
    "shortName": "Battery Park City/Vesey St.",
    "lat": 40.715029,
    "lon": -74.017775
  },
  {
    "stopId": "nycf:137",
    "localStopId": "137",
    "name": "St. George",
    "shortName": "St. George",
    "lat": 40.646072,
    "lon": -74.074231
  },
  {
    "stopId": "nycf:138",
    "localStopId": "138",
    "name": "Midtown West 39th St-Pier 79",
    "shortName": "Midtown West 39th St-Pier 79",
    "lat": 40.760323,
    "lon": -74.004075
  },
  {
    "stopId": "nycf:141",
    "localStopId": "141",
    "name": "Ferry Point Park",
    "shortName": "Ferry Point Park",
    "lat": 40.805455,
    "lon": -73.837305
  },
  {
    "stopId": "nycf:142",
    "localStopId": "142",
    "name": "Rockaway Beach Boulevard & Beach 102nd Street",
    "shortName": "Rockaway Beach Boulevard & Beach 102nd Street",
    "lat": 40.58383,
    "lon": -73.82362
  },
  {
    "stopId": "nycf:145",
    "localStopId": "145",
    "name": "Rockaway Beach Boulevard & Beach 118th Street",
    "shortName": "Rockaway Beach Boulevard & Beach 118th Street",
    "lat": 40.579155,
    "lon": -73.839088
  },
  {
    "stopId": "nycf:149",
    "localStopId": "149",
    "name": "Rockaway Beach Boulevard & Beach 96th Street",
    "shortName": "Rockaway Beach Boulevard & Beach 96th Street",
    "lat": 40.585465,
    "lon": -73.81766
  },
  {
    "stopId": "nycf:150",
    "localStopId": "150",
    "name": "Rockaway Beach Boulevard & Beach 79th Street",
    "shortName": "Rockaway Beach Boulevard & Beach 79th Street",
    "lat": 40.588152,
    "lon": -73.805308
  },
  {
    "stopId": "nycf:151",
    "localStopId": "151",
    "name": "Rockaway Beach Boulevard & Beach 67th Street",
    "shortName": "Rockaway Beach Boulevard & Beach 67th Street",
    "lat": 40.590786,
    "lon": -73.795489
  }
];

export const NYCFERRY_ROUTES: readonly NycFerryRoute[] = [
  {
    "routeId": "AS",
    "shortName": "AS",
    "longName": "Astoria",
    "color": "#FF6B00",
    "textColor": "#FFFFFF"
  },
  {
    "routeId": "ER",
    "shortName": "ER",
    "longName": "East River",
    "color": "#00839C",
    "textColor": "#FFFFFF"
  },
  {
    "routeId": "RES",
    "shortName": "RES",
    "longName": "Rockaway East",
    "color": "#00A1E1",
    "textColor": "#FFFFFF"
  },
  {
    "routeId": "RS",
    "shortName": "RS",
    "longName": "Rockaway-Soundview",
    "color": "#4E008E",
    "textColor": "#FFFFFF"
  },
  {
    "routeId": "RWS",
    "shortName": "RWS",
    "longName": "Rockaway West",
    "color": "#00A1E1",
    "textColor": "#FFFFFF"
  },
  {
    "routeId": "SB",
    "shortName": "SB",
    "longName": "South Brooklyn",
    "color": "#FFD100",
    "textColor": "#FFFFFF"
  },
  {
    "routeId": "SG",
    "shortName": "SG",
    "longName": "St. George",
    "color": "#D0006F",
    "textColor": "#FFFFFF"
  }
];
