export interface CommunicationCard {
  id: string;
  label: string;
  visualSymbol: string;
  audioText: string;
  category: 'NEEDS' | 'EMOTIONS' | 'RESPONSES';
}
