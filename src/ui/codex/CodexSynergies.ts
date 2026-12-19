import { NEON_PALETTE, TOWER_CONFIGS, type TowerType } from '../../config/gameConfig.ts';

export interface SynergySimNode {
  readonly type: TowerType;
  readonly x: number;
  readonly y: number;
  readonly isPrimary?: boolean;
}

export interface SynergyRecipe {
  readonly id: string;
  readonly title: string;
  readonly requiredLabel: string;
  readonly radiusLabel: string;
  readonly bonusSummary: string;
  readonly description: string;
  readonly linkColor: number;
  readonly simKind: 'MESH' | 'RELAY_SLOW' | 'RELAY_EMP' | 'BASTION';
  readonly nodes: readonly SynergySimNode[];
}

export function getSynergiesForTower(type: TowerType): readonly SynergyRecipe[] {
  const lbl = TOWER_CONFIGS[type].label.toUpperCase();
  const isSupport = type === 'sandbox' || type === 'emp' || type === 'honeypot' || type === 'nanite' || type === 'scanner';
  const partnerA: TowerType = isSupport ? 'firewall' : 'sandbox';
  const partnerB: TowerType = isSupport ? 'railgun' : 'emp';

  const specialA: SynergyRecipe =
    (type === 'tesla' || type === 'emp')
      ? {
        id: 'voltaic', title: 'SOBRECARGA VOLTAICA (TESLA + EMP)', requiredLabel: 'TESLA COIL + EMP',
        radiusLabel: 'ENLACE IN-RANGE', bonusSummary: '+2 SALTOS DE ARCO (x6) + 20% DMG',
        description: 'Enlazar Tesla Coil con un nodo EMP sobrecarga el arco eléctrico hasta 6 saltos en cadena e inflige +20% de daño sobre enemigos marcados.',
        linkColor: 0x38b6ff, simKind: 'RELAY_EMP',
        nodes: [{ type: 'emp', x: -48, y: -52, isPrimary: type === 'emp' }, { type: 'tesla', x: 48, y: -52, isPrimary: type === 'tesla' }],
      }
      : (type === 'honeypot' || type === 'railgun')
        ? {
          id: 'precision_trap', title: 'TRAMPA DE PRECISIÓN (HONEYPOT + RAILGUN)', requiredLabel: 'HONEYPOT + RAILGUN',
          radiusLabel: 'ENLACE IN-RANGE', bonusSummary: '+25% VULN + 20% RELAY + 70% PEN',
          description: 'Honeypot expone a las amenazas con +25% daño recibido y absorbe interrupciones enemigas mientras Railgun las atraviesa con daño amplificado.',
          linkColor: 0xffae00, simKind: 'RELAY_SLOW',
          nodes: [{ type: 'honeypot', x: -48, y: -52, isPrimary: type === 'honeypot' }, { type: 'railgun', x: 48, y: -52, isPrimary: type === 'railgun' }],
        }
        : (type === 'nanite' || type === 'firewall')
          ? {
            id: 'corrosive_fire', title: 'FUEGO CORROSIVO (NANITE + FIREWALL)', requiredLabel: 'NANITE SWARM + FIREWALL',
            radiusLabel: 'ENLACE IN-RANGE', bonusSummary: 'CORROSIÓN -65% REGEN + 20% DMG',
            description: 'Las nubes de Nanite Swarm aplican corrosión acumulable y frenan la regeneración de jefes mientras Firewall dispara ráfagas amplificadas +20%.',
            linkColor: 0x7cff00, simKind: 'RELAY_SLOW',
            nodes: [{ type: 'nanite', x: -48, y: -52, isPrimary: type === 'nanite' }, { type: 'firewall', x: 48, y: -52, isPrimary: type === 'firewall' }],
          }
          : {
            id: 'cryo_focus', title: 'FOCO CRIOGÉNICO (SANDBOX + ANTIVIRUS)', requiredLabel: 'SANDBOX + ANTIVIRUS',
            radiusLabel: 'ENLACE IN-RANGE', bonusSummary: 'SLOW 50% + 20% DAÑO LÁSER',
            description: 'Sandbox ralentiza 50% a los paquetes blindados en su campo mientras Antivirus los ejecuta con haces láser amplificados (+20% daño).',
            linkColor: NEON_PALETTE.yellow, simKind: 'RELAY_SLOW',
            nodes: [{ type: 'sandbox', x: -48, y: -52, isPrimary: type === 'sandbox' }, { type: 'antivirus', x: 48, y: -52, isPrimary: type === 'antivirus' }],
          };

  const specialB: SynergyRecipe = {
    id: 'relay_gen', title: isSupport ? `RELAY OFENSIVO (${lbl} + ${TOWER_CONFIGS[partnerB].label.toUpperCase()})` : `RELAY CONTROL (${lbl} + HONEYPOT)`,
    requiredLabel: isSupport ? `${lbl} + ${TOWER_CONFIGS[partnerB].label.toUpperCase()}` : `${lbl} + HONEYPOT`,
    radiusLabel: 'ENLACE IN-RANGE', bonusSummary: '+20% DAÑO SOBRE DEBUFFS',
    description: 'Cualquier torre de soporte (Sandbox, EMP, Honeypot o Nanite) enlazada con una torre de daño activa +20% de daño sobre amenazas bajo control o debuff.',
    linkColor: NEON_PALETTE.yellow, simKind: type === 'emp' ? 'RELAY_EMP' : 'RELAY_SLOW',
    nodes: isSupport
      ? [{ type, x: -48, y: -52, isPrimary: true }, { type: partnerB, x: 48, y: -52 }]
      : [{ type: 'honeypot', x: -48, y: -52 }, { type, x: 48, y: -52, isPrimary: true }],
  };

  return [
    {
      id: 'mesh', title: 'MESH OVERCLOCK', requiredLabel: `${lbl} + 2 TORRES ALIADAS`,
      radiusLabel: `EN RANGO (${TOWER_CONFIGS[type].range}px)`, bonusSummary: '+15% CADENCIA DE FUEGO COMPARTIDA',
      description: 'Cuando una torre enlaza con 2 o más torres aliadas dentro de su radio base, toda la malla sincroniza sus relojes ganando +15% velocidad de disparo.',
      linkColor: NEON_PALETTE.cyan, simKind: 'MESH',
      nodes: [{ type, x: 0, y: -48, isPrimary: true }, { type: partnerA, x: -82, y: -56 }, { type: partnerB, x: 82, y: -56 }],
    },
    specialA,
    specialB,
    {
      id: 'bastion', title: 'FIREWALL BASTION', requiredLabel: `${lbl} CENTRAL + 2 ALIADOS EN NODO CLAVE`,
      radiusLabel: 'CERCA DEL CORE / CRUCE', bonusSummary: '+18% ALCANCE EFECTIVO + MESH +15% CAD',
      description: 'Una torre posicionada cerca del Core Server o intersección de rutas con 2+ aliados dentro de su radio expande su perímetro táctico un +18% adicional.',
      linkColor: NEON_PALETTE.green, simKind: 'BASTION',
      nodes: [{ type, x: 0, y: -46, isPrimary: true }, { type: 'firewall', x: -82, y: -62 }, { type: 'honeypot', x: 82, y: -62 }],
    },
  ];
}
