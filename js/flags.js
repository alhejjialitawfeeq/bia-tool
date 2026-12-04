// Flags that travel with the data (and with undo snapshots):
// sample  – the loaded data is the fictional sample ("Try mode")
// exported – a report was exported for the current data (workflow step 4)
// Browser storage is only touched inside the functions.

export const SAMPLE_KEY = 'bia-tool-sample';
export const EXPORTED_KEY = 'bia-tool-exported';

function read(key) {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch (e) {
    return false;
  }
}

function write(key, on, offValue) {
  try {
    if (on) window.localStorage.setItem(key, '1');
    else if (offValue === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, offValue);
  } catch (e) {
    /* ignore */
  }
}

export function sampleFlag() {
  return read(SAMPLE_KEY);
}

export function setSampleFlag(on) {
  write(SAMPLE_KEY, on, '0');
}

export function exportedFlag() {
  return read(EXPORTED_KEY);
}

export function setExportedFlag(on) {
  write(EXPORTED_KEY, on, null);
}

export function getFlags() {
  return { sample: sampleFlag(), exported: exportedFlag() };
}

export function setFlags({ sample, exported }) {
  if (typeof sample === 'boolean') setSampleFlag(sample);
  if (typeof exported === 'boolean') setExportedFlag(exported);
}
