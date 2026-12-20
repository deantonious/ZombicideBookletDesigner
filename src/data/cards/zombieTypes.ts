export interface ZombieTypeDef {
  id: string;
  label: string;
  defaultIcon: 'zombie' | 'shooter';
  defaultLayout: 'standard' | 'rush' | 'extra' | 'abomination';
}

export const ZOMBIE_TYPES: ZombieTypeDef[] = [
  { id: 'walkers', label: 'Walkers', defaultIcon: 'zombie', defaultLayout: 'standard' },
  { id: 'runners', label: 'Runners', defaultIcon: 'zombie', defaultLayout: 'standard' },
  { id: 'brutes', label: 'Brutes', defaultIcon: 'zombie', defaultLayout: 'standard' },
  { id: 'fatties', label: 'Fatties', defaultIcon: 'zombie', defaultLayout: 'standard' },
  { id: 'abomination', label: 'Abomination', defaultIcon: 'zombie', defaultLayout: 'abomination' },
  { id: 'shooters', label: 'Shooters', defaultIcon: 'shooter', defaultLayout: 'standard' },
  { id: 'skinners', label: 'Skinners', defaultIcon: 'zombie', defaultLayout: 'standard' },
  { id: 'skinner-fatties', label: 'Skinner Fatties', defaultIcon: 'zombie', defaultLayout: 'standard' },
  { id: 'skinner-runners', label: 'Skinner Runners', defaultIcon: 'zombie', defaultLayout: 'standard' },
  { id: 'crawlers', label: 'Crawlers', defaultIcon: 'zombie', defaultLayout: 'standard' },
  { id: 'toxic-walkers', label: 'Toxic Walkers', defaultIcon: 'zombie', defaultLayout: 'standard' },
  { id: 'toxic-runners', label: 'Toxic Runners', defaultIcon: 'zombie', defaultLayout: 'standard' },
  { id: 'toxic-fatties', label: 'Toxic Fatties', defaultIcon: 'zombie', defaultLayout: 'standard' },
  { id: 'toxic-abomination', label: 'Toxic Abomination', defaultIcon: 'zombie', defaultLayout: 'abomination' },
  { id: 'berserker-walkers', label: 'Berserker Walkers', defaultIcon: 'zombie', defaultLayout: 'standard' },
  { id: 'berserker-runners', label: 'Berserker Runners', defaultIcon: 'zombie', defaultLayout: 'standard' },
  { id: 'berserker-fatties', label: 'Berserker Fatties', defaultIcon: 'zombie', defaultLayout: 'standard' },
  { id: 'berserker-abomination', label: 'Berserker Abomination', defaultIcon: 'zombie', defaultLayout: 'abomination' },
  { id: 'seekers', label: 'Seekers', defaultIcon: 'zombie', defaultLayout: 'standard' },
  { id: 'sleepers', label: 'Sleepers', defaultIcon: 'zombie', defaultLayout: 'standard' },
  { id: 'crowz', label: 'Crowz', defaultIcon: 'zombie', defaultLayout: 'standard' },
  { id: 'wolfz', label: 'Wolfz', defaultIcon: 'zombie', defaultLayout: 'standard' },
  { id: 'necromancer', label: 'Necromancer', defaultIcon: 'zombie', defaultLayout: 'standard' },
  { id: 'brute-rush', label: 'Brute Rush!', defaultIcon: 'zombie', defaultLayout: 'rush' },
  { id: 'walker-rush', label: 'Walker Rush!', defaultIcon: 'zombie', defaultLayout: 'rush' },
  { id: 'fatty-rush', label: 'Fatty Rush!', defaultIcon: 'zombie', defaultLayout: 'rush' },
  { id: 'extra-activation', label: 'Extra Activation', defaultIcon: 'zombie', defaultLayout: 'extra' },
];
