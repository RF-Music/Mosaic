import { fold } from './util';

// Every country's name in English, by its two-letter code. (The website asks the browser for these, but iPhone apps like this one can't:
// the part of JavaScript that knows them is missing, so places came out as Sturge Town, JM)
const NAMES =
  'ADAndorra|AEUnited Arab Emirates|AFAfghanistan|AGAntigua & Barbuda|AIAnguilla|ALAlbania|AMArmenia|AOAngola|AQAntarctica|' +
  'ARArgentina|ASAmerican Samoa|ATAustria|AUAustralia|AWAruba|AXÅland Islands|AZAzerbaijan|BABosnia & Herzegovina|BBBarbados|' +
  'BDBangladesh|BEBelgium|BFBurkina Faso|BGBulgaria|BHBahrain|BIBurundi|BJBenin|BLSt. Barthélemy|BMBermuda|BNBrunei|BOBolivia|' +
  'BQCaribbean Netherlands|BRBrazil|BSBahamas|BTBhutan|BVBouvet Island|BWBotswana|BYBelarus|BZBelize|CACanada|' +
  'CCCocos (Keeling) Islands|CDCongo - Kinshasa|CFCentral African Republic|CGCongo - Brazzaville|CHSwitzerland|CICôte d’Ivoire|' +
  'CKCook Islands|CLChile|CMCameroon|CNChina|COColombia|CRCosta Rica|CUCuba|CVCape Verde|CWCuraçao|CXChristmas Island|CYCyprus|' +
  'CZCzechia|DEGermany|DJDjibouti|DKDenmark|DMDominica|DODominican Republic|DZAlgeria|ECEcuador|EEEstonia|EGEgypt|' +
  'EHWestern Sahara|EREritrea|ESSpain|ETEthiopia|FIFinland|FJFiji|FKFalkland Islands|FMMicronesia|FOFaroe Islands|FRFrance|' +
  'GAGabon|GBUnited Kingdom|GDGrenada|GEGeorgia|GFFrench Guiana|GGGuernsey|GHGhana|GIGibraltar|GLGreenland|GMGambia|GNGuinea|' +
  'GPGuadeloupe|GQEquatorial Guinea|GRGreece|GSSouth Georgia & South Sandwich Islands|GTGuatemala|GUGuam|GWGuinea-Bissau|GYGuyana|' +
  'HKHong Kong SAR China|HMHeard & McDonald Islands|HNHonduras|HRCroatia|HTHaiti|HUHungary|IDIndonesia|IEIreland|ILIsrael|' +
  'IMIsle of Man|INIndia|IOBritish Indian Ocean Territory|IQIraq|IRIran|ISIceland|ITItaly|JEJersey|JMJamaica|JOJordan|JPJapan|' +
  'KEKenya|KGKyrgyzstan|KHCambodia|KIKiribati|KMComoros|KNSt. Kitts & Nevis|KPNorth Korea|KRSouth Korea|KWKuwait|KYCayman Islands|' +
  'KZKazakhstan|LALaos|LBLebanon|LCSt. Lucia|LILiechtenstein|LKSri Lanka|LRLiberia|LSLesotho|LTLithuania|LULuxembourg|LVLatvia|' +
  'LYLibya|MAMorocco|MCMonaco|MDMoldova|MEMontenegro|MFSt. Martin|MGMadagascar|MHMarshall Islands|MKNorth Macedonia|MLMali|' +
  'MMMyanmar (Burma)|MNMongolia|MOMacao SAR China|MPNorthern Mariana Islands|MQMartinique|MRMauritania|MSMontserrat|MTMalta|' +
  'MUMauritius|MVMaldives|MWMalawi|MXMexico|MYMalaysia|MZMozambique|NANamibia|NCNew Caledonia|NENiger|NFNorfolk Island|NGNigeria|' +
  'NINicaragua|NLNetherlands|NONorway|NPNepal|NRNauru|NUNiue|NZNew Zealand|OMOman|PAPanama|PEPeru|PFFrench Polynesia|' +
  'PGPapua New Guinea|PHPhilippines|PKPakistan|PLPoland|PMSt. Pierre & Miquelon|PNPitcairn Islands|PRPuerto Rico|' +
  'PSPalestinian Territories|PTPortugal|PWPalau|PYParaguay|QAQatar|RERéunion|RORomania|RSSerbia|RURussia|RWRwanda|SASaudi Arabia|' +
  'SBSolomon Islands|SCSeychelles|SDSudan|SESweden|SGSingapore|SHSt. Helena|SISlovenia|SJSvalbard & Jan Mayen|SKSlovakia|' +
  'SLSierra Leone|SMSan Marino|SNSenegal|SOSomalia|SRSuriname|SSSouth Sudan|STSão Tomé & Príncipe|SVEl Salvador|SXSint Maarten|' +
  'SYSyria|SZEswatini|TCTurks & Caicos Islands|TDChad|TFFrench Southern Territories|TGTogo|THThailand|TJTajikistan|TKTokelau|' +
  'TLTimor-Leste|TMTurkmenistan|TNTunisia|TOTonga|TRTürkiye|TTTrinidad & Tobago|TVTuvalu|TWTaiwan|TZTanzania|UAUkraine|UGUganda|' +
  'UMU.S. Outlying Islands|USUnited States|UYUruguay|UZUzbekistan|VAVatican City|VCSt. Vincent & Grenadines|VEVenezuela|' +
  'VGBritish Virgin Islands|VIU.S. Virgin Islands|VNVietnam|VUVanuatu|WFWallis & Futuna|WSSamoa|YEYemen|YTMayotte|ZASouth Africa|' +
  'ZMZambia|ZWZimbabwe|XKKosovo';

let BY: Record<string, string> | null = null;
// '' if it isn't a country's code
export function regionName(code: string) {
  if (!BY) {
    BY = {};
    for (const x of NAMES.split('|')) BY[x.slice(0, 2)] = x.slice(2);
  }
  return BY[code] || '';
}

// and the other way round: a country's code from its name, or what else people call it ('' if it isn't one)
let CODE: Record<string, string> | null = null;
export function regionCode(name: string) {
  if (!CODE) {
    CODE = {
      uk: 'GB', 'great britain': 'GB', britain: 'GB', usa: 'US', us: 'US', 'united states of america': 'US', america: 'US', uae: 'AE', holland: 'NL', korea: 'KR',
      turkey: 'TR', 'czech republic': 'CZ', 'ivory coast': 'CI', burma: 'MM', 'hong kong': 'HK', macau: 'MO', palestine: 'PS',
    };
    for (const x of NAMES.split('|')) CODE[fold(x.slice(2))] ??= x.slice(0, 2);
  }
  return CODE[fold(name)] || '';
}
