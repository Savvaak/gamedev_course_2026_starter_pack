import Phaser from 'phaser';

const PLAYER_SPEED = 245;
const AI_SPEED = 225;
const AI_SPEED_PER_PLAYER_WIN = 12;
const SHOT_SPEED = 560;
const SHOT_COOLDOWN = 500;
const AI_SHOT_REDUCTION_PER_PLAYER_WIN = 50;
const MIN_AI_SHOT_COOLDOWN = 360;
const MAX_WINS = 7;
const DIGIT_HP = 2;
const PLAYER_COLOR = 0x53e6ff;
const ENEMY_COLOR = 0xff4f91;

type Fighter = {
  body: Phaser.GameObjects.Container;
  digits: Phaser.GameObjects.Text[];
  hp: number[];
  color: number;
};

type Shot = {
  body: Phaser.GameObjects.Arc;
  vx: number;
  vy: number;
  owner: 'player' | 'enemy';
};

type Particle = {
  body: Phaser.GameObjects.Arc;
  vx: number;
  vy: number;
  life: number;
};

export class GameScene extends Phaser.Scene {
  private player!: Fighter;
  private enemy!: Fighter;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: Record<'up' | 'down' | 'left' | 'right', Phaser.Input.Keyboard.Key>;
  private background!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Text;
  private status!: Phaser.GameObjects.Text;
  private playerHealth!: Phaser.GameObjects.Text;
  private enemyHealth!: Phaser.GameObjects.Text;
  private overlay!: Phaser.GameObjects.Container;
  private overlayTitle!: Phaser.GameObjects.Text;
  private overlayAction!: Phaser.GameObjects.Text;
  private joystick!: Phaser.GameObjects.Graphics;
  private shots: Shot[] = [];
  private particles: Particle[] = [];
  private playerWins = 0;
  private enemyWins = 0;
  private round = 1;
  private lastPlayerShot = 0;
  private lastEnemyShot = 0;
  private lastDash = 0;
  private dashUntil = 0;
  private dashX = 0;
  private dashY = 0;
  private joystickPointer = -1;
  private joystickOrigin = { x: 0, y: 0 };
  private joystickVector = { x: 0, y: 0 };
  private playing = false;
  private finalCelebration = false;
  private nextFireworkAt = 0;

  constructor() {
    super('GameScene');
  }

  create(): void {
    const { width, height } = this.scale;
    this.background = this.add.graphics().setDepth(-10);
    this.drawGrid(0);
    this.player = this.createFighter('67', PLAYER_COLOR, width * 0.25, height * 0.56);
    this.enemy = this.createFighter('42', ENEMY_COLOR, width * 0.75, height * 0.56);
    this.hud = this.add.text(width / 2, 18, '', this.uiStyle(17, '#ecfaff')).setOrigin(0.5, 0);
    this.status = this.add.text(width / 2, 43, '', this.uiStyle(12, '#a0b4c4')).setOrigin(0.5, 0);
    this.playerHealth = this.add.text(18, height - 34, '', this.uiStyle(14, '#53e6ff'));
    this.enemyHealth = this.add.text(width - 18, height - 34, '', this.uiStyle(14, '#ff4f91')).setOrigin(1, 0);
    this.joystick = this.add.graphics().setDepth(8);
    this.overlay = this.add.container(width / 2, height / 2).setDepth(20);

    this.overlayTitle = this.add.text(0, -56, '', {
      ...this.uiStyle(38, '#f4fbff'),
      fontStyle: 'bold',
      stroke: '#07101a',
      strokeThickness: 6,
      align: 'center',
    }).setOrigin(0.5);
    this.overlayAction = this.add.text(0, 26, '', {
      ...this.uiStyle(16, '#53e6ff'),
      backgroundColor: '#102532',
      padding: { x: 22, y: 13 },
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    this.overlay.add([this.overlayTitle, this.overlayAction]);
    this.overlayAction.on('pointerdown', () => this.onOverlayAction());

    if (!this.input.keyboard) throw new Error('Keyboard input is unavailable.');
    this.cursors = this.input.keyboard.createCursorKeys();
    this.wasd = this.input.keyboard.addKeys({
      up: Phaser.Input.Keyboard.KeyCodes.W,
      down: Phaser.Input.Keyboard.KeyCodes.S,
      left: Phaser.Input.Keyboard.KeyCodes.A,
      right: Phaser.Input.Keyboard.KeyCodes.D,
    }) as Record<'up' | 'down' | 'left' | 'right', Phaser.Input.Keyboard.Key>;
    this.input.addPointer(1);
    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.scale.on('resize', this.onResize, this);

    this.showOverlay('67 VS 42', 'НАЖМИТЕ, ЧТОБЫ НАЧАТЬ');
    this.updateHud();
  }

  update(time: number, delta: number): void {
    const seconds = Math.min(delta / 1000, 0.04);
    this.drawGrid(time * 0.012);
    this.updateParticles(seconds);
    this.updateJoystickGraphic();
    this.updateHud();
    if (this.finalCelebration && time >= this.nextFireworkAt) {
      this.createFirework();
      this.nextFireworkAt = time + 650;
    }
    if (!this.playing) return;

    let moveX = this.joystickVector.x;
    let moveY = this.joystickVector.y;
    if (this.cursors.left.isDown || this.wasd.left.isDown) moveX -= 1;
    if (this.cursors.right.isDown || this.wasd.right.isDown) moveX += 1;
    if (this.cursors.up.isDown || this.wasd.up.isDown) moveY -= 1;
    if (this.cursors.down.isDown || this.wasd.down.isDown) moveY += 1;
    const moveLength = Math.hypot(moveX, moveY);
    if (moveLength > 0) {
      this.player.body.x += (moveX / moveLength) * PLAYER_SPEED * seconds;
      this.player.body.y += (moveY / moveLength) * PLAYER_SPEED * seconds;
    }
    this.keepInArena(this.player.body);

    if (this.cursors.space.isDown) this.firePlayer(time);
    this.updateEnemy(time, seconds);
    this.updateFighterVisuals(this.player, time);
    this.updateFighterVisuals(this.enemy, time);
    this.updateShots(seconds);
  }

  private uiStyle(size: number, color: string): Phaser.Types.GameObjects.Text.TextStyle {
    return { fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: `${size}px`, color };
  }

  private createFighter(label: string, color: number, x: number, y: number): Fighter {
    const body = this.add.container(x, y).setDepth(3);
    const colorText = `#${color.toString(16).padStart(6, '0')}`;
    const digits = label.split('').map((digit, index) => {
      const text = this.add.text((index - 0.5) * 48, 0, digit, {
        fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace',
        fontSize: '64px',
        fontStyle: 'bold',
        color: '#f5fdff',
        stroke: colorText,
        strokeThickness: 5,
        shadow: { color: colorText, blur: 20, fill: true, offsetX: 0, offsetY: 0 },
      }).setOrigin(0.5);
      body.add(text);
      return text;
    });
    return { body, digits, hp: [DIGIT_HP, DIGIT_HP], color };
  }

  private showOverlay(title: string, action: string): void {
    this.overlayTitle.setText(title);
    const titleSize = Math.min(38, Math.floor((this.scale.width - 32) / (title.length * 0.62)));
    this.overlayTitle.setFontSize(Math.max(16, titleSize));
    this.overlayAction.setText(action);
    this.overlay.setPosition(this.scale.width / 2, this.scale.height / 2);
    this.overlay.setVisible(true);
  }

  private onOverlayAction(): void {
    if (this.playing) return;
    if (this.playerWins >= MAX_WINS || this.enemyWins >= MAX_WINS) {
      this.playerWins = 0;
      this.enemyWins = 0;
      this.round = 1;
      this.finalCelebration = false;
    }
    this.resetRound();
    this.overlay.setVisible(false);
    this.playing = true;
  }

  private resetRound(): void {
    this.player.hp = [DIGIT_HP, DIGIT_HP];
    this.enemy.hp = [DIGIT_HP, DIGIT_HP];
    this.player.digits.forEach((digit) => digit.setAlpha(1).setColor('#f5fdff'));
    this.enemy.digits.forEach((digit) => digit.setAlpha(1).setColor('#f5fdff'));
    this.player.body.setPosition(this.scale.width * 0.23, this.scale.height * 0.56);
    this.enemy.body.setPosition(this.scale.width * 0.77, this.scale.height * 0.56);
    this.shots.forEach((shot) => shot.body.destroy());
    this.shots = [];
    this.updateHud();
  }

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    if (!this.playing) {
      this.onOverlayAction();
      return;
    }
    if (pointer.x < this.scale.width / 2 && pointer.wasTouch) {
      this.joystickPointer = pointer.id;
      this.joystickOrigin = { x: pointer.x, y: pointer.y };
      this.updateJoystickVector(pointer.x, pointer.y);
    } else {
      this.firePlayer(this.time.now, pointer.x, pointer.y);
    }
  }

  private onPointerMove(pointer: Phaser.Input.Pointer): void {
    if (pointer.id === this.joystickPointer && pointer.isDown) {
      this.updateJoystickVector(pointer.x, pointer.y);
    }
  }

  private onPointerUp(pointer: Phaser.Input.Pointer): void {
    if (pointer.id === this.joystickPointer) {
      this.joystickPointer = -1;
      this.joystickVector = { x: 0, y: 0 };
    }
  }

  private updateJoystickVector(x: number, y: number): void {
    const dx = x - this.joystickOrigin.x;
    const dy = y - this.joystickOrigin.y;
    const distance = Math.hypot(dx, dy);
    const scale = distance > 54 ? 54 / distance : 1;
    this.joystickVector = { x: (dx * scale) / 54, y: (dy * scale) / 54 };
  }

  private updateJoystickGraphic(): void {
    this.joystick.clear();
    if (this.joystickPointer === -1) return;
    this.joystick.lineStyle(2, PLAYER_COLOR, 0.42).strokeCircle(this.joystickOrigin.x, this.joystickOrigin.y, 54);
    this.joystick.fillStyle(PLAYER_COLOR, 0.35).fillCircle(
      this.joystickOrigin.x + this.joystickVector.x * 54,
      this.joystickOrigin.y + this.joystickVector.y * 54,
      22,
    );
  }

  private firePlayer(time: number, targetX?: number, targetY?: number): void {
    if (time - this.lastPlayerShot < SHOT_COOLDOWN) return;
    this.lastPlayerShot = time;
    const target = targetX === undefined || targetY === undefined
      ? { x: this.enemy.body.x, y: this.enemy.body.y }
      : { x: targetX, y: targetY };
    this.spawnShot(this.player, target.x, target.y, 'player');
  }

  private updateEnemy(time: number, seconds: number): void {
    const dx = this.player.body.x - this.enemy.body.x;
    const dy = this.player.body.y - this.enemy.body.y;
    const distance = Math.hypot(dx, dy) || 1;
    const aiSpeed = AI_SPEED + this.playerWins * AI_SPEED_PER_PLAYER_WIN;
    const desiredDistance = 250;
    let direction = distance > desiredDistance + 35 ? 1 : distance < desiredDistance - 35 ? -1 : 0;
    let moveX = (dx / distance) * direction;
    let moveY = (dy / distance) * direction;

    if (time > this.lastDash + Phaser.Math.Between(2400, 4200)) {
      this.lastDash = time;
      this.dashUntil = time + 240;
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      this.dashX = Math.cos(angle);
      this.dashY = Math.sin(angle);
    }
    if (time < this.dashUntil) {
      moveX = this.dashX * 2.7;
      moveY = this.dashY * 2.7;
    }
    const moveLength = Math.hypot(moveX, moveY);
    if (moveLength > 0) {
      this.enemy.body.x += (moveX / moveLength) * aiSpeed * seconds;
      this.enemy.body.y += (moveY / moveLength) * aiSpeed * seconds;
    }
    this.keepInArena(this.enemy.body);

    const aiShotCooldown = Math.max(
      MIN_AI_SHOT_COOLDOWN,
      SHOT_COOLDOWN * 1.45 - this.playerWins * AI_SHOT_REDUCTION_PER_PLAYER_WIN,
    );
    if (time - this.lastEnemyShot >= aiShotCooldown) {
      this.lastEnemyShot = time;
      this.spawnShot(this.enemy, this.player.body.x, this.player.body.y, 'enemy');
    }
  }

  private spawnShot(fighter: Fighter, targetX: number, targetY: number, owner: Shot['owner']): void {
    const dx = targetX - fighter.body.x;
    const dy = targetY - fighter.body.y;
    const length = Math.hypot(dx, dy) || 1;
    const vx = (dx / length) * SHOT_SPEED;
    const vy = (dy / length) * SHOT_SPEED;
    const color = fighter.color;
    const body = this.add.circle(fighter.body.x + (dx / length) * 44, fighter.body.y + (dy / length) * 44, 5, color)
      .setDepth(2)
      .setStrokeStyle(2, 0xffffff, 0.9);
    this.shots.push({ body, vx, vy, owner });
  }

  private updateShots(seconds: number): void {
    for (let index = this.shots.length - 1; index >= 0; index -= 1) {
      const shot = this.shots[index];
      shot.body.x += shot.vx * seconds;
      shot.body.y += shot.vy * seconds;
      if (shot.body.x < -20 || shot.body.x > this.scale.width + 20 || shot.body.y < -20 || shot.body.y > this.scale.height + 20) {
        shot.body.destroy();
        this.shots.splice(index, 1);
        continue;
      }

      const target = shot.owner === 'player' ? this.enemy : this.player;
      const dx = shot.body.x - target.body.x;
      const dy = shot.body.y - target.body.y;
      if (Math.hypot(dx, dy) > 48) continue;
      const digitIndex = this.findAliveDigit(target, dx);
      if (digitIndex !== -1) this.damageFighter(target, digitIndex, shot.body.x, shot.body.y);
      shot.body.destroy();
      this.shots.splice(index, 1);
      if (!this.playing) return;
    }
  }

  private findAliveDigit(fighter: Fighter, hitX: number): number {
    const localX = hitX - fighter.body.x;
    const preferred = localX < 0 ? 0 : 1;
    if (fighter.hp[preferred] > 0) return preferred;
    return fighter.hp[1 - preferred] > 0 ? 1 - preferred : -1;
  }

  private damageFighter(fighter: Fighter, digitIndex: number, x: number, y: number): void {
    fighter.hp[digitIndex] -= 1;
    const digit = fighter.digits[digitIndex];
    this.burst(x, y, fighter.color, 10);
    if (fighter.hp[digitIndex] === 0) {
      digit.setAlpha(0);
      this.burst(fighter.body.x + (digitIndex - 0.5) * 48, fighter.body.y, fighter.color, 24);
    } else {
      digit.setColor('#ff9b62');
    }
    this.updateHud();
    if (fighter.hp.every((hp) => hp === 0)) this.finishRound(fighter === this.enemy);
  }

  private updateFighterVisuals(fighter: Fighter, time: number): void {
    fighter.digits.forEach((digit, index) => {
      if (fighter.hp[index] === 1) {
        digit.x = (index - 0.5) * 48 + Math.sin(time * 0.045 + index) * 2;
      } else {
        digit.x = (index - 0.5) * 48;
      }
    });
  }

  private finishRound(playerWon: boolean): void {
    this.playing = false;
    if (playerWon) this.playerWins += 1;
    else this.enemyWins += 1;
    this.shots.forEach((shot) => shot.body.destroy());
    this.shots = [];
    this.burst(playerWon ? this.enemy.body.x : this.player.body.x, playerWon ? this.enemy.body.y : this.player.body.y, playerWon ? ENEMY_COLOR : PLAYER_COLOR, 48);

    if (this.playerWins >= MAX_WINS || this.enemyWins >= MAX_WINS) {
      const finalPlayerWin = this.playerWins >= MAX_WINS;
      this.finalCelebration = finalPlayerWin;
      this.nextFireworkAt = 0;
      if (finalPlayerWin) {
        this.showOverlay('СИИИИИКС СЕЕЕВЕЕЕЕЕЕЕЕЕН', 'ИГРАТЬ СНОВА');
      } else {
        this.showOverlay('СОРОК ДВА БРАТУХА', 'ИГРАТЬ СНОВА');
        this.showBloodEffect();
      }
    } else {
      this.round += 1;
      this.showOverlay(playerWon ? 'РАУНД ЗА 67' : 'РАУНД ЗА 42', 'СЛЕДУЮЩИЙ РАУНД');
    }
    this.updateHud();
  }

  private updateHud(): void {
    this.hud.setText(`РАУНД ${this.round}   •   ПОБЕДЫ ${this.playerWins} : ${this.enemyWins}`);
    this.status.setText(this.playing ? 'WASD / СТРЕЛКИ  ·  SPACE / КЛИК  ·  СЕНСОРНОЕ УПРАВЛЕНИЕ' : 'ДВЕ ЦИФРЫ · ДВА HP НА КАЖДУЮ');
    this.playerHealth.setText(`67  ${this.healthMarks(this.player)}`);
    this.enemyHealth.setText(`42  ${this.healthMarks(this.enemy)}`);
    this.playerHealth.y = this.scale.height - 30;
    this.enemyHealth.setPosition(this.scale.width - 18, this.scale.height - 30);
    this.hud.setPosition(this.scale.width / 2, 16);
    this.status.setPosition(this.scale.width / 2, 42);
  }

  private createFirework(): void {
    const colors = [0xffd166, 0xffffff, PLAYER_COLOR, 0xff4f91, 0x9bffb0];
    const x = Phaser.Math.Between(48, Math.max(48, this.scale.width - 48));
    const y = Phaser.Math.Between(90, Math.max(90, Math.floor(this.scale.height * 0.72)));
    this.burst(x, y, Phaser.Utils.Array.GetRandom(colors), 34);
  }

  private showBloodEffect(): void {
    const x = this.player.body.x;
    const y = this.player.body.y;
    const bloodColors = [0x8f0018, 0xc90024, 0xf21b3f];
    for (let index = 0; index < bloodColors.length; index += 1) {
      const offsetX = Phaser.Math.Between(-70, 70);
      const offsetY = Phaser.Math.Between(-45, 45);
      this.burst(x + offsetX, y + offsetY, bloodColors[index], 42);
    }
  }

  private healthMarks(fighter: Fighter): string {
    return fighter.hp.map((hp) => hp === 2 ? '●●' : hp === 1 ? '◐·' : '··').join('  ');
  }

  private burst(x: number, y: number, color: number, count: number): void {
    for (let index = 0; index < count; index += 1) {
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const speed = Phaser.Math.FloatBetween(45, count > 20 ? 260 : 160);
      const body = this.add.circle(x, y, Phaser.Math.FloatBetween(1.5, 3.5), color).setDepth(6);
      this.particles.push({ body, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: Phaser.Math.FloatBetween(0.35, 0.8) });
    }
  }

  private updateParticles(seconds: number): void {
    for (let index = this.particles.length - 1; index >= 0; index -= 1) {
      const particle = this.particles[index];
      particle.body.x += particle.vx * seconds;
      particle.body.y += particle.vy * seconds;
      particle.vx *= 0.97;
      particle.vy *= 0.97;
      particle.life -= seconds;
      particle.body.setAlpha(Math.max(0, particle.life / 0.8));
      if (particle.life <= 0) {
        particle.body.destroy();
        this.particles.splice(index, 1);
      }
    }
  }

  private keepInArena(body: Phaser.GameObjects.Container): void {
    body.x = Phaser.Math.Clamp(body.x, 56, this.scale.width - 56);
    body.y = Phaser.Math.Clamp(body.y, 94, this.scale.height - 62);
  }

  private drawGrid(offset: number): void {
    const { width, height } = this.scale;
    this.background.clear().fillStyle(0x0a0a12, 1).fillRect(0, 0, width, height);
    this.background.lineStyle(1, 0x264152, 0.22);
    const step = 48;
    const shift = offset % step;
    for (let x = -step + shift; x < width; x += step) this.background.lineBetween(x, 0, x, height);
    for (let y = -step + shift; y < height; y += step) this.background.lineBetween(0, y, width, y);
    this.background.lineStyle(1, 0x244f5a, 0.12).lineBetween(width / 2, 76, width / 2, height - 48);
  }

  private onResize(gameSize: Phaser.Structs.Size): void {
    this.drawGrid(0);
    this.overlay.setPosition(gameSize.width / 2, gameSize.height / 2);
    const title = this.overlayTitle.text;
    const titleSize = Math.min(38, Math.floor((gameSize.width - 32) / (title.length * 0.62)));
    this.overlayTitle.setFontSize(Math.max(16, titleSize));
    this.updateHud();
    this.keepInArena(this.player.body);
    this.keepInArena(this.enemy.body);
  }
}
