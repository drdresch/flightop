// Published manufacturer reference figures for common ICAO type designators.
// Values are for the base variant of each type; individual airframes can differ
// (wingtip devices, sub-variants). Anything not listed here is shown as
// "not on file" rather than estimated.
//
// Fields: name, engines (count + kind), lengthM, spanM (string where wingtip
// options create a range).

const S = (name, engines, lengthM, spanM) => ({ name, engines, lengthM, spanM });

export const AIRCRAFT_SPECS = {
  A319: S("Airbus A319", "2 × turbofan", "33.84", "34.1–35.8"),
  A320: S("Airbus A320", "2 × turbofan", "37.57", "34.1–35.8"),
  A321: S("Airbus A321", "2 × turbofan", "44.51", "34.1–35.8"),
  A19N: S("Airbus A319neo", "2 × turbofan", "33.84", "35.8"),
  A20N: S("Airbus A320neo", "2 × turbofan", "37.57", "35.8"),
  A21N: S("Airbus A321neo", "2 × turbofan", "44.51", "35.8"),
  A332: S("Airbus A330-200", "2 × turbofan", "58.82", "60.3"),
  A333: S("Airbus A330-300", "2 × turbofan", "63.66", "60.3"),
  A339: S("Airbus A330-900", "2 × turbofan", "63.66", "64.0"),
  A359: S("Airbus A350-900", "2 × turbofan", "66.8", "64.75"),
  A35K: S("Airbus A350-1000", "2 × turbofan", "73.79", "64.75"),
  A388: S("Airbus A380-800", "4 × turbofan", "72.72", "79.75"),
  BCS1: S("Airbus A220-100", "2 × turbofan", "35.0", "35.1"),
  BCS3: S("Airbus A220-300", "2 × turbofan", "38.7", "35.1"),
  B737: S("Boeing 737-700", "2 × turbofan", "33.6", "34.3–35.8"),
  B738: S("Boeing 737-800", "2 × turbofan", "39.5", "34.3–35.8"),
  B739: S("Boeing 737-900", "2 × turbofan", "42.1", "34.3–35.8"),
  B37M: S("Boeing 737 MAX 7", "2 × turbofan", "35.56", "35.9"),
  B38M: S("Boeing 737 MAX 8", "2 × turbofan", "39.52", "35.9"),
  B39M: S("Boeing 737 MAX 9", "2 × turbofan", "42.16", "35.9"),
  B752: S("Boeing 757-200", "2 × turbofan", "47.3", "38.1–41.1"),
  B753: S("Boeing 757-300", "2 × turbofan", "54.4", "38.1–41.1"),
  B763: S("Boeing 767-300", "2 × turbofan", "54.9", "47.6–50.9"),
  B764: S("Boeing 767-400ER", "2 × turbofan", "61.4", "51.9"),
  B744: S("Boeing 747-400", "4 × turbofan", "70.6", "64.4"),
  B748: S("Boeing 747-8", "4 × turbofan", "76.3", "68.4"),
  B772: S("Boeing 777-200", "2 × turbofan", "63.7", "60.9"),
  B77L: S("Boeing 777-200LR / 777F", "2 × turbofan", "63.7", "64.8"),
  B77W: S("Boeing 777-300ER", "2 × turbofan", "73.9", "64.8"),
  B788: S("Boeing 787-8", "2 × turbofan", "56.7", "60.1"),
  B789: S("Boeing 787-9", "2 × turbofan", "62.8", "60.1"),
  B78X: S("Boeing 787-10", "2 × turbofan", "68.3", "60.1"),
  E170: S("Embraer E170", "2 × turbofan", "29.9", "26.0"),
  E75L: S("Embraer E175", "2 × turbofan", "31.7", "26.0"),
  E75S: S("Embraer E175", "2 × turbofan", "31.7", "26.0"),
  E190: S("Embraer E190", "2 × turbofan", "36.2", "28.7"),
  E195: S("Embraer E195", "2 × turbofan", "38.7", "28.7"),
  CRJ2: S("Bombardier CRJ200", "2 × turbofan", "26.8", "21.2"),
  CRJ7: S("Bombardier CRJ700", "2 × turbofan", "32.3", "23.2"),
  CRJ9: S("Bombardier CRJ900", "2 × turbofan", "36.2", "24.9"),
  DH8D: S("De Havilland Canada Dash 8-400", "2 × turboprop", "32.8", "28.4"),
  AT72: S("ATR 72", "2 × turboprop", "27.2", "27.1"),
  PC12: S("Pilatus PC-12", "1 × turboprop", "14.4", "16.28"),
  C172: S("Cessna 172 Skyhawk", "1 × piston", "8.28", "11.0"),
  C182: S("Cessna 182 Skylane", "1 × piston", "8.84", "11.0"),
  SR22: S("Cirrus SR22", "1 × piston", "7.92", "11.68"),
  DA40: S("Diamond DA40", "1 × piston", "8.01", "11.94"),
  GLF6: S("Gulfstream G650", "2 × turbofan", "30.4", "30.4"),
};

export function getAircraftSpecs(plane) {
  const code = String((plane && plane.typeCode) || "").trim().toUpperCase();
  return code && AIRCRAFT_SPECS[code] ? { code, ...AIRCRAFT_SPECS[code] } : null;
}

export function lastNumber(value) {
  const match = String(value || "").match(/(\d+(?:\.\d+)?)\s*$/);
  return match ? Number(match[1]) : null;
}
