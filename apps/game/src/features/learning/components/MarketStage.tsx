import GameStage, { type GameStageProps } from '@/game/bridge/GameStage';
import apple from '../demo/art/v01-apple-v1.webp';
import tray from '../demo/art/v01-tray-v1.webp';
import mayor from '../demo/art/v01-mayor-v1.webp';
import landscape from '../demo/art/v01-market-v1.webp';
import portrait from '../demo/art/v01-portrait-v1.webp';
import orchard from '../demo/art/v01-orchard-v1.webp';
import orchardTall from '../demo/art/v01-orchard-tall-v1.webp';
import squirrel from '../demo/art/v01-squirrel-v1.webp';
import store from '../demo/art/v01-store-v1.webp';
import storeTall from '../demo/art/v01-store-tall-v1.webp';
import owl from '../demo/art/v01-owl-v1.webp';
import './market.css';

const scenes = {
  compare: { wide: landscape, tall: portrait, host: mayor },
  distribute: { wide: orchard, tall: orchardTall, host: squirrel },
  order: { wide: store, tall: storeTall, host: owl },
};

const artwork = { apple, tray };

export default function MarketStage(props: GameStageProps) {
  const { task, feedback } = props;
  const { wide, tall, host } = scenes[task.type];
  return (
    <>
      {!props.completed && (
        <>
          <picture className="market-scenery">
            <source media="(orientation: portrait)" srcSet={tall} />
            <img src={wide} alt="" />
          </picture>
          <h1 className="market-question">
            <span className="market-host" key={task.id + (feedback?.clientEventId ?? '')}>
              <img src={host} alt="" />
              {feedback?.correct && <span aria-hidden="true">★</span>}
            </span>
            <span>{task.prompt}</span>
          </h1>
        </>
      )}
      <GameStage {...props} artwork={artwork} />
    </>
  );
}
