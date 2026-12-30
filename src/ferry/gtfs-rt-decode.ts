/**
 * Tiny GTFS-RT protobuf decoder for Cloudflare Workers.
 * Reads only the FeedMessage fields SimBus needs; unknown fields are skipped.
 */

export type GtfsRtTripUpdate = {
  tripId: string;
  routeId: string | null;
  scheduleRelationship: number;
  vehicleId: string | null;
  stops: Array<{
    stopId: string | null;
    stopSequence: number | null;
    arrivalTime: number | null;
    departureTime: number | null;
    arrivalDelay: number | null;
    departureDelay: number | null;
    scheduleRelationship: number;
  }>;
};

export type GtfsRtVehicle = {
  tripId: string | null;
  routeId: string | null;
  vehicleId: string | null;
  label: string | null;
  lat: number | null;
  lon: number | null;
  bearing: number | null;
  speed: number | null;
  timestamp: number | null;
  stopId: string | null;
};

export type GtfsRtAlert = {
  id: string;
  header: string;
  description: string;
  url: string | null;
  routeIds: string[];
  stopIds: string[];
  activeStart: number | null;
  activeEnd: number | null;
};

export type GtfsRtFeed = {
  timestamp: number | null;
  tripUpdates: GtfsRtTripUpdate[];
  vehicles: GtfsRtVehicle[];
  alerts: GtfsRtAlert[];
};

const WIRE_VARINT = 0;
const WIRE_64 = 1;
const WIRE_LEN = 2;
const WIRE_32 = 5;

class Reader {
  readonly buf: Uint8Array;
  i = 0;
  constructor(buf: Uint8Array) {
    this.buf = buf;
  }
  get done(): boolean {
    return this.i >= this.buf.length;
  }
  byte(): number {
    if (this.i >= this.buf.length) throw new Error("truncated protobuf");
    return this.buf[this.i++]!;
  }
  varint(): number {
    let n = 0;
    let shift = 0;
    for (let k = 0; k < 10; k++) {
      const b = this.byte();
      n += (b & 0x7f) * 2 ** shift;
      if ((b & 0x80) === 0) return n;
      shift += 7;
    }
    throw new Error("varint too long");
  }
  bytes(len: number): Uint8Array {
    if (len < 0 || this.i + len > this.buf.length) {
      throw new Error("truncated protobuf bytes");
    }
    const slice = this.buf.subarray(this.i, this.i + len);
    this.i += len;
    return slice;
  }
  skip(wire: number): void {
    if (wire === WIRE_VARINT) {
      this.varint();
      return;
    }
    if (wire === WIRE_64) {
      this.bytes(8);
      return;
    }
    if (wire === WIRE_LEN) {
      this.bytes(this.varint());
      return;
    }
    if (wire === WIRE_32) {
      this.bytes(4);
      return;
    }
    throw new Error(`unsupported wire type ${wire}`);
  }
  float32(): number {
    const b = this.bytes(4);
    return new DataView(b.buffer, b.byteOffset, 4).getFloat32(0, true);
  }
}

function utf8(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

function eachField(
  buf: Uint8Array,
  visit: (field: number, wire: number, reader: Reader) => void,
): void {
  const reader = new Reader(buf);
  while (!reader.done) {
    const key = reader.varint();
    const field = key >>> 3;
    const wire = key & 7;
    visit(field, wire, reader);
  }
}

function readTripDescriptor(buf: Uint8Array): {
  tripId: string;
  routeId: string | null;
  scheduleRelationship: number;
} {
  let tripId = "";
  let routeId: string | null = null;
  let scheduleRelationship = 0;
  eachField(buf, (field, wire, reader) => {
    if (field === 1 && wire === WIRE_LEN) tripId = utf8(reader.bytes(reader.varint()));
    else if (field === 4 && wire === WIRE_VARINT) scheduleRelationship = reader.varint();
    else if (field === 5 && wire === WIRE_LEN) routeId = utf8(reader.bytes(reader.varint()));
    else reader.skip(wire);
  });
  return { tripId, routeId, scheduleRelationship };
}

function readVehicleDescriptor(buf: Uint8Array): {
  id: string | null;
  label: string | null;
} {
  let id: string | null = null;
  let label: string | null = null;
  eachField(buf, (field, wire, reader) => {
    if (field === 1 && wire === WIRE_LEN) id = utf8(reader.bytes(reader.varint()));
    else if (field === 2 && wire === WIRE_LEN) label = utf8(reader.bytes(reader.varint()));
    else reader.skip(wire);
  });
  return { id, label };
}

function readStopTimeEvent(buf: Uint8Array): {
  delay: number | null;
  time: number | null;
} {
  let delay: number | null = null;
  let time: number | null = null;
  eachField(buf, (field, wire, reader) => {
    if (field === 1 && wire === WIRE_VARINT) delay = reader.varint() | 0;
    else if (field === 2 && wire === WIRE_VARINT) time = reader.varint();
    else reader.skip(wire);
  });
  return { delay, time };
}

function readStopTimeUpdate(buf: Uint8Array): GtfsRtTripUpdate["stops"][number] {
  let stopSequence: number | null = null;
  let stopId: string | null = null;
  let arrivalTime: number | null = null;
  let departureTime: number | null = null;
  let arrivalDelay: number | null = null;
  let departureDelay: number | null = null;
  let scheduleRelationship = 0;
  eachField(buf, (field, wire, reader) => {
    if (field === 1 && wire === WIRE_VARINT) stopSequence = reader.varint();
    else if (field === 2 && wire === WIRE_LEN) {
      const ev = readStopTimeEvent(reader.bytes(reader.varint()));
      arrivalDelay = ev.delay;
      arrivalTime = ev.time;
    } else if (field === 3 && wire === WIRE_LEN) {
      const ev = readStopTimeEvent(reader.bytes(reader.varint()));
      departureDelay = ev.delay;
      departureTime = ev.time;
    } else if (field === 4 && wire === WIRE_LEN) {
      stopId = utf8(reader.bytes(reader.varint()));
    } else if (field === 5 && wire === WIRE_VARINT) {
      scheduleRelationship = reader.varint();
    } else reader.skip(wire);
  });
  return {
    stopId,
    stopSequence,
    arrivalTime,
    departureTime,
    arrivalDelay,
    departureDelay,
    scheduleRelationship,
  };
}

function readTripUpdate(buf: Uint8Array): GtfsRtTripUpdate {
  let trip = { tripId: "", routeId: null as string | null, scheduleRelationship: 0 };
  let vehicleId: string | null = null;
  const stops: GtfsRtTripUpdate["stops"] = [];
  eachField(buf, (field, wire, reader) => {
    if (field === 1 && wire === WIRE_LEN) trip = readTripDescriptor(reader.bytes(reader.varint()));
    else if (field === 2 && wire === WIRE_LEN) {
      stops.push(readStopTimeUpdate(reader.bytes(reader.varint())));
    } else if (field === 3 && wire === WIRE_LEN) {
      vehicleId = readVehicleDescriptor(reader.bytes(reader.varint())).id;
    } else reader.skip(wire);
  });
  return {
    tripId: trip.tripId,
    routeId: trip.routeId,
    scheduleRelationship: trip.scheduleRelationship,
    vehicleId,
    stops,
  };
}

function readPosition(buf: Uint8Array): {
  lat: number | null;
  lon: number | null;
  bearing: number | null;
  speed: number | null;
} {
  let lat: number | null = null;
  let lon: number | null = null;
  let bearing: number | null = null;
  let speed: number | null = null;
  eachField(buf, (field, wire, reader) => {
    if (field === 1 && wire === WIRE_32) lat = reader.float32();
    else if (field === 2 && wire === WIRE_32) lon = reader.float32();
    else if (field === 3 && wire === WIRE_32) bearing = reader.float32();
    else if (field === 5 && wire === WIRE_32) speed = reader.float32();
    else reader.skip(wire);
  });
  return { lat, lon, bearing, speed };
}

function readVehicle(buf: Uint8Array): GtfsRtVehicle {
  let tripId: string | null = null;
  let routeId: string | null = null;
  let vehicleId: string | null = null;
  let label: string | null = null;
  let lat: number | null = null;
  let lon: number | null = null;
  let bearing: number | null = null;
  let speed: number | null = null;
  let timestamp: number | null = null;
  let stopId: string | null = null;
  eachField(buf, (field, wire, reader) => {
    if (field === 1 && wire === WIRE_LEN) {
      const trip = readTripDescriptor(reader.bytes(reader.varint()));
      tripId = trip.tripId || null;
      routeId = trip.routeId;
    } else if (field === 2 && wire === WIRE_LEN) {
      const pos = readPosition(reader.bytes(reader.varint()));
      lat = pos.lat;
      lon = pos.lon;
      bearing = pos.bearing;
      speed = pos.speed;
    } else if (field === 5 && wire === WIRE_VARINT) timestamp = reader.varint();
    else if (field === 7 && wire === WIRE_LEN) stopId = utf8(reader.bytes(reader.varint()));
    else if (field === 8 && wire === WIRE_LEN) {
      const vehicle = readVehicleDescriptor(reader.bytes(reader.varint()));
      vehicleId = vehicle.id;
      label = vehicle.label;
    } else reader.skip(wire);
  });
  return {
    tripId,
    routeId,
    vehicleId,
    label,
    lat,
    lon,
    bearing,
    speed,
    timestamp,
    stopId,
  };
}

function readTranslated(buf: Uint8Array): string {
  let text = "";
  eachField(buf, (field, wire, reader) => {
    if (field === 1 && wire === WIRE_LEN) {
      const translation = reader.bytes(reader.varint());
      let candidate = "";
      let language = "";
      eachField(translation, (tf, tw, tr) => {
        if (tf === 1 && tw === WIRE_LEN) candidate = utf8(tr.bytes(tr.varint()));
        else if (tf === 2 && tw === WIRE_LEN) language = utf8(tr.bytes(tr.varint()));
        else tr.skip(tw);
      });
      if (!text && candidate && (!language || language === "en" || language === "eng")) {
        text = candidate;
      } else if (!text && candidate) {
        text = candidate;
      }
    } else reader.skip(wire);
  });
  return text.trim();
}

function readTimeRange(buf: Uint8Array): { start: number | null; end: number | null } {
  let start: number | null = null;
  let end: number | null = null;
  eachField(buf, (field, wire, reader) => {
    if (field === 1 && wire === WIRE_VARINT) start = reader.varint();
    else if (field === 2 && wire === WIRE_VARINT) end = reader.varint();
    else reader.skip(wire);
  });
  return { start, end };
}

function readEntitySelector(buf: Uint8Array): { routeId: string | null; stopId: string | null } {
  let routeId: string | null = null;
  let stopId: string | null = null;
  eachField(buf, (field, wire, reader) => {
    if (field === 2 && wire === WIRE_LEN) routeId = utf8(reader.bytes(reader.varint()));
    else if (field === 5 && wire === WIRE_LEN) stopId = utf8(reader.bytes(reader.varint()));
    else reader.skip(wire);
  });
  return { routeId, stopId };
}

function readAlert(buf: Uint8Array, id: string): GtfsRtAlert {
  let header = "";
  let description = "";
  let url: string | null = null;
  const routeIds: string[] = [];
  const stopIds: string[] = [];
  let activeStart: number | null = null;
  let activeEnd: number | null = null;
  eachField(buf, (field, wire, reader) => {
    if (field === 1 && wire === WIRE_LEN) {
      const range = readTimeRange(reader.bytes(reader.varint()));
      if (range.start != null) activeStart = range.start;
      if (range.end != null) activeEnd = range.end;
    } else if (field === 5 && wire === WIRE_LEN) {
      const sel = readEntitySelector(reader.bytes(reader.varint()));
      if (sel.routeId) routeIds.push(sel.routeId);
      if (sel.stopId) stopIds.push(sel.stopId);
    } else if (field === 8 && wire === WIRE_LEN) {
      url = readTranslated(reader.bytes(reader.varint())) || url;
    } else if (field === 10 && wire === WIRE_LEN) {
      header = readTranslated(reader.bytes(reader.varint()));
    } else if (field === 11 && wire === WIRE_LEN) {
      description = readTranslated(reader.bytes(reader.varint()));
    } else reader.skip(wire);
  });
  return {
    id,
    header,
    description: description || header,
    url,
    routeIds,
    stopIds,
    activeStart,
    activeEnd,
  };
}

function readHeaderTimestamp(buf: Uint8Array): number | null {
  let timestamp: number | null = null;
  eachField(buf, (field, wire, reader) => {
    if (field === 3 && wire === WIRE_VARINT) timestamp = reader.varint();
    else reader.skip(wire);
  });
  return timestamp;
}

/** Decode a GTFS-RT FeedMessage. Throws on truncated or unsupported wire data. */
export function decodeGtfsRt(bytes: Uint8Array): GtfsRtFeed {
  const tripUpdates: GtfsRtTripUpdate[] = [];
  const vehicles: GtfsRtVehicle[] = [];
  const alerts: GtfsRtAlert[] = [];
  let timestamp: number | null = null;

  eachField(bytes, (field, wire, reader) => {
    if (field === 1 && wire === WIRE_LEN) {
      timestamp = readHeaderTimestamp(reader.bytes(reader.varint()));
    } else if (field === 2 && wire === WIRE_LEN) {
      const entity = reader.bytes(reader.varint());
      let id = "";
      let tripUpdate: Uint8Array | null = null;
      let vehicle: Uint8Array | null = null;
      let alert: Uint8Array | null = null;
      let deleted = false;
      eachField(entity, (ef, ew, er) => {
        if (ef === 1 && ew === WIRE_LEN) id = utf8(er.bytes(er.varint()));
        else if (ef === 2 && ew === WIRE_VARINT) deleted = er.varint() !== 0;
        else if (ef === 3 && ew === WIRE_LEN) tripUpdate = er.bytes(er.varint());
        else if (ef === 4 && ew === WIRE_LEN) vehicle = er.bytes(er.varint());
        else if (ef === 5 && ew === WIRE_LEN) alert = er.bytes(er.varint());
        else er.skip(ew);
      });
      if (deleted) return;
      if (tripUpdate) tripUpdates.push(readTripUpdate(tripUpdate));
      if (vehicle) vehicles.push(readVehicle(vehicle));
      if (alert) alerts.push(readAlert(alert, id));
    } else reader.skip(wire);
  });

  return { timestamp, tripUpdates, vehicles, alerts };
}
