import type { LexiconEntry, WordClass } from '../../src/domain/schema';
import { CLUSTERS_32, CORE_LEXICON_SEED } from './lexiconSeed';

export interface TargetPoolWord {
  wordId: string;
  lemma: string;
  roiRank: number;
  clusterId: string;
  wordClass: WordClass;
  isCoreSeed: boolean;
}

/**
 * Curated high-yield ETS Shorter GRE Verbal TC/SE vocabulary grouped by GVF's 32 semantic clusters.
 * Ordered within each cluster roughly from highest-frequency ETS core to stretch V160+ words.
 * Combined with CORE_LEXICON_SEED (ranks 1..137) via round-robin interleaving so every
 * score band (V150..V163) stays balanced across all 32 clusters and 4 psychometric classes.
 */
const CLUSTER_EXPANSION_LISTS: Record<string, string[]> = {
  'flattery-servility': [
    'deferential', 'servile', 'ingratiate', 'adulation', 'unctuous', 'subservient',
    'toady', 'suppliant', 'compliant', 'kowtow', 'cajole', 'blandishment',
    'flattery', 'slavish', 'supplicant', 'menial', 'compliant', 'obedient',
    'defer', 'wheedle', 'fawn', 'craven', 'grovel', 'bootlick',
  ],
  'deceit-betrayal': [
    'dissemble', 'prevaricate', 'duplicitous', 'mendacious', 'chicanery', 'subterfuge',
    'perfidy', 'treachery', 'devious', 'fraudulent', 'spurious', 'charlatan',
    'impostor', 'conspire', 'collude', 'connive', 'artifice', 'stratagem',
    'ruse', 'feigned', 'disingenuous', 'deceptive', 'hoodwink', 'beguile',
    'crafty', 'sly', 'furtive', 'covert', 'underhanded', 'treacherous',
  ],
  'candor-innocence': [
    'candid', 'forthright', 'frank', 'earnest', 'guileless', 'naive',
    'credulous', 'gullible', 'sincere', 'genuine', 'transparent', 'unfeigned',
    'straightforward', 'forthcoming', 'probity', 'rectitude', 'integrity', 'wholesome',
    'unsophisticated', 'blunt', 'direct', 'outspoken', 'artlessness', 'veracious',
    'trusting', 'openhearted',
  ],
  'arrogance-scorn': [
    'haughty', 'disdainful', 'condescending', 'patronizing', 'contemptuous', 'derisive',
    'scornful', 'cavalier', 'hubris', 'pompous', 'pretentious', 'snobbish',
    'presumptuous', 'brazen', 'impudent', 'impertinent', 'bumptious', 'overbearing',
    'aloof', 'lofty', 'conceited', 'vain', 'smug', 'scoff',
    'deride', 'mock', 'belittle', 'flout',
  ],
  'hostility-malice': [
    'animosity', 'antipathy', 'enmity', 'malice', 'vindictive', 'spiteful',
    'acrimonious', 'belligerent', 'bellicose', 'pugnacious', 'truculent', 'contentious',
    'antagonistic', 'hostile', 'virulent', 'malignant', 'baleful', 'pernicious',
    'venomous', 'caustic', 'mordant', 'scathing', 'resentful', 'bitter',
    'vengeful', 'retaliate', 'vendetta', 'ire', 'wrath', 'indignant',
  ],
  'stubborn-unyielding': [
    'obstinate', 'dogged', 'resolute', 'steadfast', 'inflexible', 'unyielding',
    'adamant', 'headstrong', 'willful', 'mulish', 'intractable', 'refractory',
    'unruly', 'defiant', 'dogmatic', 'hidebound', 'rigid', 'uncompromising',
    'relentless', 'inexorable', 'pertinacious', 'stiff', 'unwavering', 'perverse',
    'contrary', 'stubbornly',
  ],
  'speech-reticence': [
    'terse', 'concise', 'succinct', 'pithy', 'curt', 'brusque',
    'abrupt', 'reserved', 'guarded', 'tightlipped', 'uncommunicative', 'muted',
    'subdued', 'hushed', 'brevity', 'compactly', 'spare', 'economical',
    'cryptically', 'understated', 'restrained', 'tacit', 'implicit', 'unspoken',
    'reclusive', 'introverted',
  ],
  'speech-excess': [
    'verbose', 'prolix', 'wordy', 'longwinded', 'rambling', 'voluble',
    'effusive', 'gushing', 'florid', 'grandiloquent', 'magniloquent', 'turgid',
    'pomposity', 'bluster', 'harangue', 'tirade', 'diatribe', 'rant',
    'prattle', 'babble', 'chatter', 'diffuse', 'digressive', 'discursive',
    'rhetorical', 'eloquent', 'glib', 'volubility',
  ],
  'praise-reverence': [
    'laud', 'acclaim', 'eulogize', 'panegyric', 'encomium', 'tribute',
    'homage', 'reverence', 'revere', 'exalt', 'lionize', 'glorify',
    'commend', 'applaud', 'approbation', 'plaudit', 'esteem', 'adulate',
    'idolize', 'deify', 'hail', 'champion', 'celebrate', 'kudos',
    'reverent', 'laudatory',
  ],
  'blame-rebuke': [
    'reproach', 'rebuke', 'reprimand', 'chide', 'berate', 'upbraid',
    'lambaste', 'excoriate', 'denounce', 'condemn', 'disparage', 'denigrate',
    'vilify', 'malign', 'calumny', 'slander', 'defame', 'impugn',
    'indict', 'arraign', 'chastise', 'admonish', 'reprove', 'cavil',
    'carp', 'opprobrium', 'censure', 'scold', 'decry', 'deplore',
  ],
  'caution-prudence': [
    'prudent', 'judicious', 'discreet', 'vigilant', 'watchful', 'leery',
    'chary', 'scrupulous', 'meticulous', 'punctilious', 'conscientious', 'methodical',
    'deliberate', 'calculated', 'measured', 'guarded', 'foresight', 'sagacious',
    'astute', 'shrewd', 'perspicacious', 'discerning', 'canny', 'cagey',
    'careful', 'provident', 'sober', 'composed',
  ],
  'rashness-boldness': [
    'reckless', 'rash', 'impulsive', 'precipitous', 'headlong', 'foolhardy',
    'temerity', 'audacity', 'brash', 'intrepid', 'dauntless', 'undaunted',
    'daring', 'venturesome', 'valiant', 'gallant', 'spirited', 'mettle',
    'pluck', 'resolve', 'zeal', 'ardor', 'impulsively', 'hasty',
    'heedless', 'unbridled', 'unrestrained',
  ],
  'apathy-detachment': [
    'apathetic', 'indifferent', 'detached', 'aloof', 'phlegmatic', 'impassive',
    'stoic', 'listless', 'languid', 'lethargic', 'torpid', 'sluggish',
    'inert', 'complacency', 'insouciant', 'blase', 'jaded', 'cynical',
    'dispassionate', 'clinical', 'impersonal', 'desultory', 'lackadaisical', 'tepidly',
    'unmoved', 'callous', 'numb',
  ],
  'generosity-mercy': [
    'altruistic', 'philanthropic', 'munificent', 'charitable', 'benign', 'clemency',
    'lenience', 'forbearing', 'forgiving', 'merciful', 'compassionate', 'humane',
    'sympathetic', 'gracious', 'cordial', 'affable', 'amiable', 'genial',
    'amicable', 'hospitable', 'lavish', 'bountiful', 'generosity', 'beneficent',
    'solicitous', 'leniently', 'indulgent',
  ],
  'greed-frugality': [
    'frugal', 'thrifty', 'sparing', 'economical', 'stingy', 'miserly',
    'niggardly', 'penurious', 'mercenary', 'venal', 'rapacious', 'voracious',
    'insatiable', 'acquisitive', 'grasping', 'cupidity', 'greed', 'extravagant',
    'prodigal', 'profligate', 'spendthrift', 'squander', 'opulent', 'affluent',
    'lucrative', 'pecuniary', 'solvent', 'insolvent',
  ],
  'fear-timidity': [
    'timid', 'timorous', 'diffident', 'apprehensive', 'anxious', 'dread',
    'consternation', 'dismay', 'panic', 'quail', 'cower', 'flinch',
    'recoil', 'shrink', 'falter', 'hesitant', 'tentative', 'meek',
    'submissive', 'cowardly', 'fainthearted', 'skittish', 'uneasy', 'foreboding',
    'misgiving', 'qualm', 'compunction',
  ],
  'intensity-extremes': [
    'ardent', 'passionate', 'impassioned', 'fervid', 'fiery', 'intense',
    'acute', 'keen', 'piercing', 'poignant', 'trenchant', 'incisive',
    'emphatic', 'strident', 'shrill', 'rabid', 'fanatical', 'zealotry',
    'moderate', 'muted', 'mild', 'lukewarm', 'pallid', 'insipid',
    'vapid', 'bland', 'banal', 'pedestrian', 'prosaic', 'mundane',
  ],
  'duration-fleeting': [
    'fleeting', 'evanescent', 'transitory', 'momentary', 'brief', 'shortlived',
    'impermanent', 'fugitive', 'enduring', 'abiding', 'perpetual', 'incessant',
    'unremitting', 'relentless', 'chronic', 'inveterate', 'entrenched', 'ingrained',
    'indelible', 'immutable', 'permanent', 'sporadic', 'intermittent', 'fitful',
    'protracted', 'lingering', 'prolonged',
  ],
  'abundance-scarcity': [
    'abundant', 'plentiful', 'profuse', 'bounteous', 'replete', 'teeming',
    'rife', 'plethora', 'surfeit', 'glut', 'excess', 'superfluous',
    'redundant', 'lavish', 'meager', 'sparse', 'scanty', 'scarce',
    'paucity', 'shortage', 'deficit', 'impoverished', 'indigent', 'frugal',
    'stint', 'deplete', 'exhaust',
  ],
  'clarity-obscurity': [
    'pellucid', 'limpid', 'perspicuous', 'articulate', 'coherent', 'explicit',
    'unambiguous', 'patent', 'manifest', 'evident', 'salient', 'conspicuous',
    'obscure', 'murky', 'nebulous', 'vague', 'ambiguous', 'abstruse',
    'recondite', 'esoteric', 'arcane', 'enigmatic', 'inscrutable', 'unfathomable',
    'labyrinthine', 'convoluted', 'byzantine', 'obfuscate', 'muddle', 'bewilder',
  ],
  'severity-mildness': [
    'stringent', 'rigorous', 'rigor', 'stern', 'harsh', 'bleak',
    'stark', 'grim', 'dour', 'forbidding', 'spartan', 'ascetic',
    'punitive', 'ruthless', 'merciless', 'pitiless', 'unsparing', 'brutal',
    'gentle', 'benign', 'mild', 'temperate', 'moderate', 'lax',
    'remiss', 'negligent', 'slack', 'soften', 'blunt',
  ],
  'trivial-momentous': [
    'trivial', 'petty', 'paltry', 'negligible', 'inconsequential', 'insignificant',
    'marginal', 'incidental', 'peripheral', 'superficial', 'shallow', 'nominal',
    'token', 'momentous', 'pivotal', 'paramount', 'cardinal', 'crucial',
    'vital', 'substantive', 'weighty', 'grave', 'solemn', 'profound',
    'monumental', 'epochal', 'seminal',
  ],
  'contradiction-masking': [
    'contradict', 'refute', 'rebut', 'confute', 'debunk', 'disprove',
    'invalidate', 'negate', 'nullify', 'rescind', 'revoke', 'retract',
    'recant', 'renounce', 'disavow', 'spurn', 'repel', 'counter',
    'antithesis', 'paradox', 'irony', 'incongruous', 'discrepant', 'divergent',
    'cloak', 'veil', 'shroud', 'camouflage', 'gloss', 'whitewash',
  ],
  'support-corroboration': [
    'substantiate', 'validate', 'verify', 'attest', 'confirm', 'affirm',
    'ratify', 'endorse', 'sanction', 'uphold', 'sustain', 'buttress',
    'fortify', 'reinforce', 'shore', 'underpin', 'undergird', 'advocate',
    'espouse', 'back', 'second', 'abet', 'foster', 'nurture',
    'concur', 'assent', 'accord', 'cohere',
  ],
  'mitigation-soothing': [
    'mitigate', 'alleviate', 'allay', 'appease', 'propitiate', 'conciliate',
    'pacify', 'soothe', 'quell', 'subdue', 'palliate', 'attenuate',
    'moderate', 'relieve', 'ease', 'remedy', 'redress', 'rectify',
    'salve', 'balm', 'solace', 'console', 'reconcile', 'defuse',
    'disarm', 'amelioration', 'concede', 'yield',
  ],
  'worsening-provocation': [
    'provoke', 'incite', 'instigate', 'goad', 'prod', 'spur',
    'kindle', 'inflame', 'agitate', 'antagonize', 'irk', 'vex',
    'exasperate', 'infuriate', 'rankle', 'fester', 'escalate', 'intensify',
    'compound', 'heighten', 'amplify', 'magnify', 'undermine', 'sabotage',
    'erode', 'impair', 'vitiate', 'corrupt', 'taint', 'mar',
  ],
  'prevention-avoidance': [
    'avert', 'ward', 'thwart', 'foil', 'stymie', 'impede',
    'hinder', 'hamper', 'obstruct', 'encumber', 'fetter', 'shackle',
    'curtail', 'stem', 'curb', 'stifle', 'suppress', 'quash',
    'elude', 'evade', 'shun', 'abstain', 'forgo', 'refrain',
    'skirt', 'sidestep', 'bypass', 'obviate', 'deter', 'dissuade',
  ],
  'cause-consequence': [
    'catalyze', 'spark', 'instill', 'beget', 'spawn', 'generate',
    'induce', 'prompt', 'impel', 'compel', 'coerce', 'constrain',
    'entail', 'ensue', 'result', 'culminate', 'repercussion', 'ramification',
    'aftermath', 'corollary', 'sequel', 'foreshadow', 'harbinger', 'precursor',
    'augur', 'presage', 'herald', 'omen',
  ],
  'change-instability': [
    'volatile', 'erratic', 'fickle', 'mutable', 'protean', 'chameleon',
    'fluctuate', 'oscillate', 'waver', 'falter', 'swerve', 'veer',
    'shift', 'metamorphose', 'transmute', 'flux', 'turbulent', 'tumultuous',
    'tempestuous', 'chaotic', 'precarious', 'tenuous', 'fragile', 'unstable',
    'unpredictable', 'whimsical', 'arbitrary',
  ],
  'polysemy-restraint': [
    'curb', 'rein', 'bridle', 'contain', 'bottle', 'checkmate',
    'veto', 'freeze', 'suspend', 'stay', 'defer', 'adjourn',
    'remit', 'waive', 'temperate', 'measured', 'stanch', 'damper',
    'modulate', 'regulate', 'hedge', 'bound', 'circumscribe', 'confine',
  ],
  'polysemy-stewardship': [
    'nurture', 'cultivate', 'shepherd', 'steward', 'conserve', 'ration',
    'hoard', 'amass', 'garner', 'accrue', 'marshal', 'muster',
    'deploy', 'wield', 'ply', 'channel', 'vest', 'endow',
    'entrust', 'bequeath', 'tender', 'render', 'yield', 'bear',
  ],
  'polysemy-judgment': [
    'pedantic', 'pedestrian', 'plasticity', 'catholic', 'eclectic', 'wanting',
    'trying', 'taxing', 'exacting', 'telling', 'striking', 'pointed',
    'measured', 'sound', 'acute', 'singular', 'marked', 'pronounced',
    'decided', 'studied', 'calculated', 'affectedly', 'contrived', 'forced',
    'strained', 'labored', 'facile', 'glib',
  ],
};

function buildGreTargetPool(): TargetPoolWord[] {
  const clusterDomain = new Map<string, WordClass>(
    CLUSTERS_32.map((c) => [c.clusterId, c.targetDomain])
  );

  const seen = new Set<string>();
  const pool: TargetPoolWord[] = [];

  // 1. Core curated 137 seed words preserve ranks 1..137
  const sortedSeeds = [...CORE_LEXICON_SEED].sort((a, b) => a.roiRank - b.roiRank);
  for (const seed of sortedSeeds) {
    const id = seed.lemma.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    pool.push({
      wordId: id,
      lemma: id,
      roiRank: pool.length + 1,
      clusterId: seed.clusterId,
      wordClass: seed.wordClass,
      isCoreSeed: true,
    });
  }

  // 2. Round-robin interleave across all 32 clusters so every rank band (V150..V163)
  // stays balanced across all clusters and psychometric word classes.
  const clusterIds = CLUSTERS_32.map((c) => c.clusterId);
  const maxDepth = Math.max(
    ...clusterIds.map((cid) => (CLUSTER_EXPANSION_LISTS[cid] ?? []).length)
  );

  for (let depth = 0; depth < maxDepth; depth += 1) {
    for (const cid of clusterIds) {
      const list = CLUSTER_EXPANSION_LISTS[cid] ?? [];
      const raw = list[depth];
      if (!raw) continue;
      const lemma = raw.toLowerCase().trim();
      if (!lemma || lemma.length < 3 || seen.has(lemma)) continue;
      seen.add(lemma);
      pool.push({
        wordId: lemma,
        lemma,
        roiRank: pool.length + 1,
        clusterId: cid,
        wordClass: clusterDomain.get(cid) ?? 'attitude_posture',
        isCoreSeed: false,
      });
    }
  }

  return pool;
}

export const GRE_TARGET_POOL: TargetPoolWord[] = buildGreTargetPool();

export const TARGET_POOL_BY_LEMMA = new Map<string, TargetPoolWord>(
  GRE_TARGET_POOL.map((w) => [w.lemma, w])
);

/**
 * Allocates deterministic integer roiRank values cleanly across 1..1300 with +1 stride,
 * eliminating the old +7 stride that hit a 127-word ceiling at rank 1250.
 */
export function createDynamicRankAllocator(
  initialLexicon: Map<string, LexiconEntry>
): { allocate: (lemma: string) => number } {
  const usedRanks = new Set<number>();
  for (const w of GRE_TARGET_POOL) usedRanks.add(w.roiRank);
  for (const entry of initialLexicon.values()) usedRanks.add(entry.roiRank);

  let cursor = GRE_TARGET_POOL.length + 1;

  return {
    allocate(lemma: string): number {
      const normalized = lemma.toLowerCase();
      const seeded = TARGET_POOL_BY_LEMMA.get(normalized);
      if (seeded) return seeded.roiRank;
      const existing = initialLexicon.get(normalized);
      if (existing) return existing.roiRank;

      while (usedRanks.has(cursor) && cursor < 1300) {
        cursor += 1;
      }
      if (cursor <= 1300) {
        usedRanks.add(cursor);
        return cursor++;
      }
      // If all 1..1300 slots are somehow full, return 1300 cleanly (valid schema upper bound)
      return 1300;
    },
  };
}
