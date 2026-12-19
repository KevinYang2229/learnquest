import { useVillageMusic } from '../demo/village-music';
import type { ReactNode } from 'react';
import type { VillageAudio } from '../demo/village-audio';
import type { VillageEvents, VillageStop } from '@learnquest/contracts';
import { createEventBus, type EventBus } from '@learnquest/game-core';
import { Button } from '@learnquest/ui';
import { useEffect, useRef, useState } from 'react';
import starling from '../demo/art/v01-starling-v1.webp';
import village from '../demo/art/v01-village-v1.webp';
import meadow from '../demo/art/v01-meadow-v1.webp';
import walker from '../demo/art/v01-walker-v1.webp';
import villagers from '../demo/art/v01-villagers-v1.webp';
import './village.css';

const hosts = ['rabbit', 'squirrel', 'owl'] as const;
const places = ['bridge', 'ring', 'mill'] as const;
const labels = {
  rabbit: '兔子村長',
  squirrel: '松鼠',
  owl: '貓頭鷹',
  bridge: '小橋',
  ring: '蘑菇圈',
  mill: '風車',
  gate: '村口',
};
const messages = {
  rabbit: '市集來了兩籃蘋果，你能幫我比一比嗎？',
  squirrel: '果園豐收了！可以幫我把蘋果分成一樣多嗎？',
  owl: '出貨前，請幫我把籃子從少到多排好。',
  bridge: '蝴蝶飛過小橋，河裡的荷葉也在曬太陽。',
  ring: '你找到藏在花叢裡的蘑菇圈了！',
  mill: '山丘上的風車把穀子磨成了麵粉。',
  gate: '歡迎來到兔子村！',
};

const companionMessages = {
  ...messages,
  bridge: '小星仔和蝴蝶一起飛！去蘑菇圈看看吧。',
  ring: '小星仔在星光裡跳舞！去風車玩吧。',
  mill: '小星仔跟著風車轉了一圈！',
};

interface VillageProps {
  companion?: boolean;
  audio?: VillageAudio | null;
  settings?: ReactNode;
  effectsToggle?: ReactNode;
  /** Extra toolbar control before the sound toggles (the demo's parent entry). */
  hudExtra?: ReactNode;
  backdrop?: boolean;
  taskIndex?: number;
  accept?: () => void;
}

export default function Village({
  companion = false,
  audio = null,
  effectsToggle,
  hudExtra,
  settings,
  backdrop = false,
  taskIndex = 0,
  accept,
}: VillageProps) {
  if (!accept)
    return (
      <img
        aria-hidden={backdrop}
        className={
          backdrop
            ? 'pointer-events-none fixed inset-0 -z-10 h-full w-full object-cover'
            : 'w-full rounded-3xl'
        }
        src={village}
        alt={backdrop ? '' : '兔子村的大家向你道謝'}
      />
    );
  return (
    <WalkableVillage
      companion={companion}
      effectsToggle={effectsToggle}
      hudExtra={hudExtra}
      audio={audio}
      settings={settings}
      taskIndex={taskIndex}
      accept={accept}
    />
  );
}

function WalkableVillage({
  companion,
  audio,
  effectsToggle,
  hudExtra,
  settings,
  taskIndex,
  accept,
}: {
  companion: boolean;
  audio: VillageAudio | null;
  settings: ReactNode;
  effectsToggle: ReactNode;
  hudExtra: ReactNode;
  taskIndex: number;
  accept: () => void;
}) {
  const music = useVillageMusic();
  const container = useRef<HTMLDivElement>(null);
  const pause = useRef<HTMLDialogElement>(null);
  const channel = useRef<EventBus<VillageEvents> | null>(null);
  const [ready, setReady] = useState<boolean | null>(null);
  const [walking, setWalking] = useState(false);
  const [place, setPlace] = useState<VillageStop | null>(null);
  const active = hosts[taskIndex] ?? 'rabbit';
  const start = hosts[taskIndex - 1] ?? 'gate';

  useEffect(() => {
    const parent = container.current;
    if (!parent) return;
    const bus = createEventBus<VillageEvents>();
    channel.current = bus;
    bus.on('village:ready', setReady);
    bus.on('village:depart', (target) => {
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) audio?.play('steps');
      else audio?.stop();
      setWalking(true);
      setPlace(target);
    });
    bus.on('village:arrive', (target) => {
      audio?.arrive(target);
      setWalking(false);
      setPlace(target);
    });
    let destroy: (() => void) | undefined;
    void import('@/game/bridge/village-bridge')
      .then(({ mountVillage }) => {
        if (!bus.disposed)
          destroy = mountVillage(parent, bus, {
            start,
            active,
            walker,
            villagers,
            meadow,
            companion: companion ? starling : null,
          });
      })
      .catch(() => {
        if (!bus.disposed) setReady(false);
      });
    return () => {
      audio?.pause(false);
      audio?.stop();
      channel.current = null;
      bus.dispose();
      destroy?.();
    };
  }, [audio, start, active, companion]);

  const goal = companion
    ? '小星仔跟來了！帶牠去小橋看蝴蝶。'
    : taskIndex === 0
      ? '幫完三位村民，星星蛋就會孵化！'
      : '星星蛋還差 ' + (hosts.length - taskIndex) + ' 顆星，去找' + labels[active] + '吧！';
  const hostIndex = hosts.findIndex((key) => key === place);
  const text =
    ready === null
      ? '正在走進兔子村…'
      : !ready
        ? '地圖載入失敗，仍可直接開始任務。'
        : walking
          ? '正在前往' + (place ? labels[place] : '小徑') + '…'
          : !place
            ? goal
            : hostIndex >= 0 && hostIndex < taskIndex
              ? '謝謝你的幫忙！下一站是' + labels[active] + '。'
              : hostIndex > taskIndex
                ? '先去幫幫' + labels[active] + '，我在這裡等你！'
                : (companion ? companionMessages : messages)[place];
  const enabled = music.status === 'on' || music.status === 'loading';
  const musicToggle = (
    <Button
      variant="secondary"
      aria-pressed={enabled}
      onClick={() => {
        if (enabled) music.stop();
        else void music.start();
      }}
    >
      {enabled ? '關閉音樂' : music.status === 'error' ? '重試音樂' : '開啟音樂'}
    </Button>
  );
  return (
    <>
      <div className="village-hud">
        <h1 id="demo-title" className="text-3xl font-bold text-brand">
          <span className="sr-only">LearnQuest 數學冒險 · </span>兔子村
        </h1>
        <div className="village-quest text-child font-bold" data-testid="village-quest">
          <span aria-hidden="true">★</span> 任務 {taskIndex + 1} / {hosts.length}
          <span className="village-objective">找{labels[active]}</span>
        </div>
        {hudExtra}
        {effectsToggle}
        {musicToggle}
        <Button
          variant="secondary"
          disabled={!ready}
          onClick={() => {
            music.pause(true);
            audio?.pause(true);
            channel.current?.emit('village:pause', true);
            pause.current?.showModal();
          }}
        >
          暫停
        </Button>
        {music.status === 'error' && <span role="status">音樂暫時無法播放</span>}
        {music.status === 'loading' && (
          <span role="status" className="sr-only">
            正在載入音樂
          </span>
        )}
      </div>
      <div className="village-map w-full">
        <div className="village-world relative isolate overflow-hidden rounded-3xl">
          <img
            className="aspect-video w-full"
            src={meadow}
            alt="兔子村的市集、松鼠果園與貓頭鷹倉庫"
          />
          <div
            ref={container}
            className="absolute inset-0 touch-none"
            data-testid="village-stage"
            aria-hidden="true"
          />
        </div>
        <dialog
          ref={pause}
          className="m-auto max-h-[90dvh] overflow-y-auto rounded-3xl bg-surface p-4 backdrop:bg-ink/60"
          aria-label="村莊暫停"
          onClose={() => {
            music.pause(false);
            audio?.pause(false);
            if (walking && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
              audio?.play('steps');
            channel.current?.emit('village:pause', false);
          }}
        >
          <div className="flex flex-wrap justify-center gap-4">
            {settings}
            <div className="flex flex-col items-center gap-2">
              {enabled && (
                <Button variant="secondary" onClick={music.stop}>
                  關閉音樂
                </Button>
              )}
              <label className="flex flex-col text-child">
                音樂音量
                <input
                  className="min-h-touch accent-brand"
                  type="range"
                  min="0"
                  max="100"
                  value={music.volume}
                  onChange={(event) => music.adjust(event.currentTarget.valueAsNumber)}
                />
              </label>
            </div>
          </div>
          <Button onClick={() => pause.current?.close()}>繼續探索</Button>
        </dialog>
        <div className="village-destinations" role="group" aria-label="前往村莊地點">
          {[...hosts, ...places].map((key, i) => (
            <Button
              key={key}
              variant={key === active ? 'primary' : 'secondary'}
              disabled={!ready}
              aria-pressed={place === key}
              data-stop={key}
              aria-current={key === active ? 'step' : undefined}
              aria-label={labels[key]}
              onClick={() => channel.current?.emit('village:visit', key)}
            >
              <span className="village-icon" aria-hidden="true" />
              {(key === active || i < taskIndex) && (
                <span className="village-badge" aria-hidden="true">
                  {key === active ? '★' : '✓'}
                </span>
              )}
              {labels[key]}
            </Button>
          ))}
        </div>
        <div className="village-message" data-walking={walking} data-place={place}>
          {!place ? (
            <span
              className="starling-art"
              data-form={companion ? 'bird' : 'egg'}
              aria-hidden="true"
            />
          ) : (
            <span className="village-icon" aria-hidden="true" data-stop={place} />
          )}
          <p className="text-child" role="status">
            {!walking && hostIndex >= 0 && place && (
              <strong className="mr-2">{labels[place]}</strong>
            )}
            {text}
          </p>
        </div>
        {place === active && !walking && (
          <Button data-village-accept onClick={accept}>
            接受任務
          </Button>
        )}
      </div>
    </>
  );
}
