import { describe, it, expect } from 'vitest';
import { Sim } from '../src/sim/sim';

describe('Werkstatt-Upgrades gelten für alle Mitspieler', () => {
  it('ein Upgrade von Spieler A hilft sofort auch Spieler B – auch wenn B später dazukommt', () => {
    const sim = Sim.newGame();
    sim.money = 1e6;
    expect(sim.buyManualUpgrade('hands', 'a')).toBe(true);
    expect(sim.buyManualUpgrade('finger', 'a')).toBe(true);
    // B hat noch nie etwas getan, bekommt trotzdem die Upgrades
    expect(sim.handsOf('b')).toBe(2);
    expect(sim.getManual('b').up.finger).toBe(1);
    // B nimmt eine Banane und kauft ein Upgrade: A hat es auch
    sim.manualTake(-1, 'b');
    expect(sim.buyManualUpgrade('hands', 'b')).toBe(true);
    expect(sim.getManual('a').up.hands).toBe(2);
    expect(sim.handsOf('a')).toBe(3);
    // Der nächste Preis ist für alle gleich
    expect(sim.manualUpgradeCost('hands', 'a')).toBe(sim.manualUpgradeCost('hands', 'b'));
  });
});
