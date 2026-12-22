import { ANIMATION_MEDIA_BYTES } from "./film-capacity.mjs";

// One authenticated request. A length-prefixed JSON manifest comes first,
// followed by one length-prefixed binary record per null input, in first-use
// order. Scores live in the manifest. No asset IDs, URLs or per-clip tokens.
export const FILM_STREAM = "application/vnd.letai.film-v1";

function prefix(bytes) {
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, bytes.byteLength);
  return size;
}

export function streamFilm(manifest, inputs, signal) {
  const controller = new AbortController();
  const cancel = signal ? AbortSignal.any([controller.signal, signal]) : controller.signal;
  let index = -1;
  return new ReadableStream({
    async pull(output) {
      cancel.throwIfAborted();
      const bytes = index < 0 ? new TextEncoder().encode(JSON.stringify(manifest)) : await inputs[index](cancel);
      cancel.throwIfAborted();
      output.enqueue(prefix(bytes));
      output.enqueue(bytes);
      if (++index === inputs.length) output.close();
    },
    cancel() { controller.abort(); },
  });
}

export const canStreamFilm = () => typeof ReadableStream !== "undefined" && typeof TextDecoder !== "undefined" && "body" in Response.prototype;

// Turn a playback response, streamed or plain JSON, into the player's own mix.
// An MP4 has no separate audio and passes through unchanged.
export async function readFilm(response, signal) {
  const streamed = response.headers?.get("content-type")?.split(";")[0] === FILM_STREAM;
  const film = streamed ? await readFilmStream(response, signal) : await response.json();
  if (film.kind === "mp4") return film;
  const { audio, tracks, ...screen } = film;
  const sources = [];
  const mix = tracks.map(({ input, type, length, ...track }) => {
    if (Array.isArray(audio[input]?.cues)) return { ...track, input, duration: length, cues: audio[input].cues };
    if (streamed) return { ...track, input, duration: length, bytes: audio[input] };
    sources[input] ??= `data:${type};base64,${audio[input]}`;
    return { ...track, input, duration: length, src: sources[input] };
  });
  return { ...screen, tracks: mix };
}

export async function readFilmStream(response, signal) {
  const reader = response.body.getReader();
  let rest = new Uint8Array(0), timer;
  const stop = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", stop, { once: true });
  async function read(length) {
    const bytes = new Uint8Array(length);
    let offset = 0;
    while (offset < length) {
      if (signal.aborted) throw signal.reason;
      if (!rest.length) {
        timer = setTimeout(stop, 60000);
        const next = await reader.read();
        clearTimeout(timer);
        if (next.done) throw new Error("Incomplete film");
        rest = next.value;
      }
      const count = Math.min(rest.length, length - offset);
      bytes.set(rest.subarray(0, count), offset);
      offset += count;
      rest = rest.subarray(count);
    }
    return bytes;
  }
  async function record(limit) {
    const size = new DataView((await read(4)).buffer).getUint32(0);
    if (!size || size > limit) throw new Error("Invalid film record");
    return read(size);
  }
  function finish() {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
    reader.releaseLock();
  }
  const pending = [];
  let film;
  try {
    film = JSON.parse(new TextDecoder().decode(await record(48 * 1024 * 1024)));
    film.audio = film.audio.map(item => item ?? new Promise(resolve => pending.push(resolve)));
  } catch (error) {
    stop();
    finish();
    throw error;
  }
  // Resolve outstanding clips to null on interruption. A later seek or
  // replay can report the failure without an unhandled promise rejection.
  async function receive() {
    let remaining = ANIMATION_MEDIA_BYTES;
    try {
      for (const resolve of pending) {
        const bytes = await record(remaining);
        remaining -= bytes.length;
        resolve(bytes);
      }
    } catch {
      stop();
      for (const resolve of pending) resolve(null);
    } finally { finish(); }
  }
  void receive();
  return film;
}
