// NetCDF classic fixed-size arrays, encoded big-endian as specified by CDF-1.
// Coordinates and model data come from the same displayed grid used by valueAt.
function modelFile({selected, positions}) {
  const dimensions = ["time", "depth", "lat", "lon"];
  const size = dimensions.map(name => selected[name].length);
  const fill = -9999;
  const coords = [
    ["time", selected.time.map(i => Date.parse(A.dates[i]) / 1000), {standard_name:"time",units:"seconds since 1970-01-01 00:00:00 UTC",calendar:"gregorian",axis:"T"}],
    ["depth", selected.depth.map(i => M.depth[i]), {standard_name:"depth",units:"m",positive:"down",axis:"Z"}],
    ["lat", selected.lat.map(i => M.lat[i]), {standard_name:"latitude",units:"degrees_north",axis:"Y"}],
    ["lon", selected.lon.map(i => M.lon[i]), {standard_name:"longitude",units:"degrees_east",axis:"X"}],
  ];
  const variables = coords.map(([name, values, attrs], i) => ({name, dims:[i], attrs, type:6, values}));
  const fields = [
    ["water_temp","sea_water_temperature","degree_Celsius"],
    ["salinity","sea_water_practical_salinity","1e-3"],
    ["water_u","eastward_sea_water_velocity","m s-1"],
    ["water_v","northward_sea_water_velocity","m s-1"],
  ];
  for (const [name, standard, units] of fields) {
    const values = new Float32Array(positions.length * selected.time.length);
    const [scale,offset,missing] = M.packing[name];
    let index = 0;
    for (const day of selected.time) {
      const raw = M.frames[day][name];
      for (const pos of positions) values[index++] = raw[pos] === missing ? fill : raw[pos] * scale + offset;
    }
    variables.push({name,dims:[0,1,2,3],type:5,attrs:{standard_name:standard,units,_FillValue:fill},values});
  }
  const bytes = [], encoder = new TextEncoder();
  function uint(value) { bytes.push(value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255); }
  function string(value) {
    const encoded = encoder.encode(value);
    uint(encoded.length);
    for (const b of encoded) bytes.push(b);
    while (bytes.length % 4) bytes.push(0);
  }
  function attrs(obj) {
    uint(12); uint(Object.keys(obj).length);
    for (const [key,value] of Object.entries(obj)) {
      string(key);
      if (typeof value === "number") {
        uint(5); uint(1);
        const buf = new DataView(new ArrayBuffer(4)); buf.setFloat32(0,value); uint(buf.getUint32(0));
      } else { uint(2); string(value); }
    }
  }
  bytes.push(67,68,70,1); uint(0); // magic and zero unlimited records
  uint(10); uint(size.length);
  dimensions.forEach((name,i) => {string(name); uint(size[i]);});
  attrs({Conventions:"CF-1.8",title:"Gulf Explorer HYCOM subset",source:dataSources.model,
    history:"Subset of the eight noon UTC fields of GOMu0.04 expt 90.1m000. Display grid sampled at 0.32 degrees and 14 depths."});
  uint(11); uint(variables.length);
  const offsets = [];
  for (const v of variables) {
    string(v.name); uint(v.dims.length); v.dims.forEach(uint); attrs(v.attrs); uint(v.type);
    uint(v.values.length * (v.type === 6 ? 8 : 4));
    offsets.push(bytes.length); uint(0);
  }
  const header = Uint8Array.from(bytes), headerView = new DataView(header.buffer);
  const chunks = [header];
  let next = header.length;
  variables.forEach((v,i) => {
    headerView.setUint32(offsets[i], next);
    const width = v.type === 6 ? 8 : 4;
    const buf = new DataView(new ArrayBuffer(v.values.length * width));
    v.values.forEach((value,j) => {
      if (width === 8) buf.setFloat64(j*width,value);
      else buf.setFloat32(j*width,value);
    });
    chunks.push(buf.buffer);
    next += buf.byteLength;
  });
  return new Blob(chunks,{type:"application/x-netcdf"});
}
