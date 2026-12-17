import { useEffect, useRef, useState } from 'react';
import ogg from './art/v01-bgm-village.ogg';
import mp3 from './art/v01-bgm-village.mp3';

async function decode(ctx: AudioContext, url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('Village music unavailable');
  return ctx.decodeAudioData(await response.arrayBuffer());
}

type Playback = { ctx: AudioContext; output: GainNode; request: AbortController };
function release(track: Playback | null) {
  if (!track) return;
  track.request.abort();
  track.output.disconnect();
  void track.ctx.close().catch(() => {});
}

// Owned only by the walkable map. Never resume on tab focus or task return.
export function useVillageMusic() {
  const current = useRef<Playback | null>(null);
  const [status, setStatus] = useState<'off' | 'loading' | 'on' | 'error'>('off');
  const [volume, setVolume] = useState(25);
  function stop() {
    release(current.current);
    current.current = null;
    setStatus('off');
  }
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) stop();
    };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', stop);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', stop);
      release(current.current);
      current.current = null;
    };
  }, []);
  async function start() {
    if (current.current || document.hidden) return;
    setStatus('loading');
    let active: Playback | null = null;
    try {
      const ctx = new AudioContext();
      const output = ctx.createGain();
      const request = new AbortController();
      active = { ctx, output, request };
      current.current = active;
      output.gain.value = volume / 100;
      output.connect(ctx.destination);
      await ctx.resume();
      const buffer = await decode(ctx, ogg, request.signal).catch((error: unknown) => {
        if (request.signal.aborted) throw error;
        return decode(ctx, mp3, request.signal);
      });
      if (current.current !== active) return;
      const player = ctx.createBufferSource();
      player.buffer = buffer;
      player.loop = true;
      player.connect(output);
      player.start();
      setStatus('on');
    } catch {
      if (current.current !== active) return;
      stop();
      setStatus('error');
    }
  }
  function adjust(value: number) {
    setVolume(value);
    const track = current.current;
    if (track) track.output.gain.setTargetAtTime(value / 100, track.ctx.currentTime, 0.02);
  }
  function pause(paused: boolean) {
    const track = current.current;
    if (!track) return;
    void (paused ? track.ctx.suspend() : track.ctx.resume()).catch(() => {
      if (current.current === track) stop();
    });
  }
  return { status, volume, adjust, start, stop, pause };
}
