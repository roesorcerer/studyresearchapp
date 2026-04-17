import { Geofence } from '../types';

// Coordinates to be filled by researcher before deployment.
// Radius in meters. Use 60–80m to account for indoor GPS drift.
// Measure with Google Maps satellite view before deployment.
export const GEOFENCES: Geofence[] = [
  { id: 'library', lat: 46.820177642469076, lng: -92.08418039935749, radius: 60 }, 
  { id: 'cafe', lat: 46.818606508798645, lng: -92.08503870623879, radius: 50 },
  { id: 'lecture_hall', lat: 46.81740977336289, lng: -92.08576558488511, radius: 70 },]
export const WORK_APPS = [
  'com.adobe.reader',
  'com.goodreader',
  'com.microsoft.Word',
  'com.microsoft.Excel',
  'com.apple.Notes',
  'io.notion.app',
  'com.jetbrains.rider',
  'com.microsoft.VSCode',
  'com.overleaf.Overleaf',
  'org.zotero.zotero',
];
