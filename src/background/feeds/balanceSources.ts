import type { Category, CountryCode } from '../../shared/contracts';
import { googleNews } from './googleNews';
import type { FeedSource } from './sources';

/**
 * Outlets added so each country's list has more than one editorial side, which
 * the compare view needs before it can call a coverage gap a gap. All go
 * through the Google News proxy: it needs no extra host permission.
 */

function viaGoogleNews(domain: string): (country: CountryCode, category: Category) => string | null {
  return (country, category) => googleNews(country, category, domain);
}

export const BALANCE_SOURCES: readonly FeedSource[] = [
  { sourceId: 'foxnews', sourceName: 'Fox News', countries: ['US'], url: viaGoogleNews('foxnews.com') },
  { sourceId: 'nypost', sourceName: 'New York Post', countries: ['US'], url: viaGoogleNews('nypost.com') },
  { sourceId: 'telegraph', sourceName: 'The Telegraph', countries: ['GB'], url: viaGoogleNews('telegraph.co.uk') },
  { sourceId: 'thetimes', sourceName: 'The Times', countries: ['GB'], url: viaGoogleNews('thetimes.com') },
  { sourceId: 'theaustralian', sourceName: 'The Australian', countries: ['AU'], url: viaGoogleNews('theaustralian.com.au') },
  { sourceId: 'swarajya', sourceName: 'Swarajya', countries: ['IN'], url: viaGoogleNews('swarajyamag.com') },
  { sourceId: 'nationalpost', sourceName: 'National Post', countries: ['CA'], url: viaGoogleNews('nationalpost.com') },
  { sourceId: 'welt', sourceName: 'Die Welt', countries: ['DE'], url: viaGoogleNews('welt.de') },
  { sourceId: 'lefigaro', sourceName: 'Le Figaro', countries: ['FR'], url: viaGoogleNews('lefigaro.fr') },
  { sourceId: 'estadao', sourceName: 'Estadão', countries: ['BR'], url: viaGoogleNews('estadao.com.br') },
  { sourceId: 'dailymaverick', sourceName: 'Daily Maverick', countries: ['ZA'], url: viaGoogleNews('dailymaverick.co.za') },
  { sourceId: 'iol', sourceName: 'IOL', countries: ['ZA'], url: viaGoogleNews('iol.co.za') },
];
