import Phaser from 'phaser';
import { GameScene } from './GameScene';

export function createGame(parent: string): Phaser.Game {
  return new Phaser.Game({
    type: Phaser.CANVAS, parent, width: '100%', height: '100%', backgroundColor: '#102d35',
    scene: [GameScene], audio: { noAudio: true },
    scale: { mode: Phaser.Scale.RESIZE, autoCenter: Phaser.Scale.CENTER_BOTH },
    fps: { target: 40 },
  });
}
