import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  SafeAreaView,
  TouchableOpacity,
  TextInput,
  Alert,
  Platform,
} from 'react-native';
import Constants from 'expo-constants';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { Colors, Spacing, Radius, Font } from '../src/constants/theme';
import { getSettings, addEvent, removeEvent, updateEvent } from '../src/storage/settingsStore';
import { getLogStats } from '../src/storage/logStore';
import { getNextEventInfo } from '../src/sensors/calendarSensor';
import { getCurrentLocation } from '../src/sensors/locationSensor';
import { getStationaryMinutes } from '../src/sensors/motionSensor';
import { getCurrentAppId, getAppOpenMinutes, setCurrentApp } from '../src/sensors/appUsageSensor';
import {
  buildSensorContext,
  getLastNudgeMinutes,
  startBackgroundTriggers,
} from '../src/tasks/backgroundNudge';
import { evaluateNudgeEligibility } from '../src/ai/nudgeEngine';
import { isExtendedCooldown } from '../src/ai/suppressionManager';
import { GEOFENCES } from '../src/constants/geofences';
import { CalendarEvent, StressLevel, LocationId } from '../src/types';

// react-native-maps uses native modules not available in Expo Go.
// Lazy-import so the app doesn't crash on startup in Expo Go.
const isExpoGo = Constants.executionEnvironment === 'storeClient';

let MapView: any = null;
let Marker: any = null;
let Circle: any = null;
let Callout: any = null;
let PROVIDER_GOOGLE: any = null;

if (!isExpoGo) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Maps = require('react-native-maps');
  MapView = Maps.default;
  Marker = Maps.Marker;
  Circle = Maps.Circle;
  Callout = Maps.Callout;
  PROVIDER_GOOGLE = Maps.PROVIDER_GOOGLE;
}

const LOCATION_LABELS: Record<LocationId | 'other', string> = {
  library: 'Library',
  cafe: 'Café',
  lecture_hall: 'Lecture Hall',
  other: 'Other',
};

const DAY_NAMES = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday',
  'Thursday', 'Friday', 'Saturday',
];

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const STRESS_DISPLAY: Record<StressLevel, { label: string; color: string; bg: string }> = {
  high: { label: 'High', color: Colors.redDark, bg: Colors.redLight },
  med: { label: 'Med', color: Colors.grey, bg: Colors.greyLight },
  low: { label: 'Low', color: Colors.tealDark, bg: Colors.tealLight },
};

export default function HomeScreen() {
  const [stats, setStats] = useState({
    total: 0, completed: 0, skipped: 0, stoppedEarly: 0,
  });
  const [location, setLocation] = useState<LocationId | 'other'>('other');
  const [stationaryMin, setStationaryMin] = useState(0);
  const [appId, setAppId] = useState('none');
  const [appOpenMin, setAppOpenMin] = useState(0);
  const [nextEventMin, setNextEventMin] = useState(999);
  const [nextEventName, setNextEventName] = useState<string | null>(null);
  const [nudgeStatus, setNudgeStatus] = useState('Loading...');
  const [micActive] = useState(false);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const mapRef = useRef<any>(null);

  // Calendar state
  const [allEvents, setAllEvents] = useState<CalendarEvent[]>([]);
  const [showEventForm, setShowEventForm] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formStart, setFormStart] = useState('09:00');
  const [formEnd, setFormEnd] = useState('10:00');
  const [formDays, setFormDays] = useState<number[]>([]);
  const [formStress, setFormStress] = useState<StressLevel>('med');
  const [formLocation, setFormLocation] = useState<LocationId | undefined>(undefined);

  const loadData = useCallback(async () => {
    const s = await getSettings();
    setAllEvents(s.events);
    const st = await getLogStats();
    setStats(st);

    setLocation(getCurrentLocation());
    setStationaryMin(getStationaryMinutes());
    setAppId(getCurrentAppId());
    setAppOpenMin(getAppOpenMinutes());

    // Fetch live GPS coordinates for the map
    try {
      let { status } = await Location.getForegroundPermissionsAsync();
      if (status !== 'granted') {
        const req = await Location.requestForegroundPermissionsAsync();
        status = req.status;
      }
      if (status === 'granted') {
        // Try cached position first for speed, fall back to active fetch
        const cached = await Location.getLastKnownPositionAsync();
        if (cached) {
          setUserCoords({ lat: cached.coords.latitude, lng: cached.coords.longitude });
        } else {
          const fresh = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          setUserCoords({ lat: fresh.coords.latitude, lng: fresh.coords.longitude });
        }
      }
    } catch {
      // Location unavailable — map will center on geofences instead
    }

    const nextEvent = await getNextEventInfo();
    setNextEventMin(nextEvent.minutesUntil);
    setNextEventName(nextEvent.eventName);

    const context = await buildSensorContext();
    const lastNudge = await getLastNudgeMinutes();
    const extCooldown = await isExtendedCooldown();
    const eligibility = await evaluateNudgeEligibility(
      context, lastNudge, extCooldown,
    );

    setNudgeStatus(
      eligibility.eligible
        ? `Nudge window open${nextEvent.minutesUntil <= 60 ? ` \u2014 ${nextEvent.eventName || 'event'} in ${nextEvent.minutesUntil} min` : ''}`
        : eligibility.reason || 'Suppressed',
    );
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
      const interval = setInterval(loadData, 30000);
      return () => clearInterval(interval);
    }, [loadData]),
  );

  // Start background triggers once when the home screen first mounts.
  // Safe to call repeatedly — internally guards against duplicate registration.
  useEffect(() => {
    startBackgroundTriggers().catch((err) =>
      console.warn('[CMHT] startBackgroundTriggers failed:', err),
    );
  }, []);

  // Fit map to show user + all geofences whenever coordinates update
  useEffect(() => {
    if (!mapRef.current) return;
    const points = GEOFENCES.map((gf) => ({
      latitude: gf.lat,
      longitude: gf.lng,
    }));
    if (userCoords) {
      points.push({ latitude: userCoords.lat, longitude: userCoords.lng });
    }
    if (points.length > 0) {
      mapRef.current.fitToCoordinates(points, {
        edgePadding: { top: 40, right: 40, bottom: 40, left: 40 },
        animated: true,
      });
    }
  }, [userCoords]);

  const today = new Date();
  const dayName = DAY_NAMES[today.getDay()];
  const adherence =
    stats.total > 0
      ? Math.round((stats.completed / stats.total) * 100)
      : 0;
  const isEligible = nudgeStatus.startsWith('Nudge window open');

  // ─── Helpers ───

  const formatAppDuration = (min: number): string => {
    const h = Math.floor(min / 60);
    const m = min % 60;
    if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
    return `${m}m`;
  };

  const appLabel = (id: string): string =>
    id === 'pdf_reader' ? 'PDF' : id === 'ide' ? 'IDE' : 'Word';

  const handleStartWorkSession = (bundleId: string) => {
    setCurrentApp(bundleId);
    loadData();
  };

  const handleEndWorkSession = () => {
    setCurrentApp('none');
    loadData();
  };

  // ─── Calendar helpers ───

  const todayEvents = allEvents
    .filter((ev) => ev.repeatDays.includes(today.getDay()))
    .sort((a, b) => {
      const [ah, am] = a.startTime.split(':').map(Number);
      const [bh, bm] = b.startTime.split(':').map(Number);
      return ah * 60 + am - (bh * 60 + bm);
    });

  const getEventStatus = (ev: CalendarEvent): 'active' | 'upcoming' | 'passed' => {
    const now = new Date();
    const currentMin = now.getHours() * 60 + now.getMinutes();
    const [sh, sm] = ev.startTime.split(':').map(Number);
    const [eh, em] = ev.endTime.split(':').map(Number);
    const start = sh * 60 + sm;
    const end = eh * 60 + em;
    if (currentMin >= start && currentMin <= end) return 'active';
    if (currentMin < start) return 'upcoming';
    return 'passed';
  };

  const toggleFormDay = (day: number) => {
    setFormDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const resetEventForm = () => {
    setFormName('');
    setFormStart('09:00');
    setFormEnd('10:00');
    setFormDays([]);
    setFormStress('med');
    setFormLocation(undefined);
    setEditingEventId(null);
    setShowEventForm(false);
  };

  const openEditForm = (ev: CalendarEvent) => {
    setFormName(ev.name);
    setFormStart(ev.startTime);
    setFormEnd(ev.endTime);
    setFormDays([...ev.repeatDays]);
    setFormStress(ev.stressLevel);
    setFormLocation(ev.locationTag);
    setEditingEventId(ev.id);
    setShowEventForm(true);
  };

  const handleSaveEvent = async () => {
    if (!formName.trim()) {
      Alert.alert('Error', 'Please enter an event name.');
      return;
    }
    if (formDays.length === 0) {
      Alert.alert('Error', 'Please select at least one day.');
      return;
    }

    if (editingEventId) {
      const updated: CalendarEvent = {
        id: editingEventId,
        name: formName.trim(),
        startTime: formStart,
        endTime: formEnd,
        repeatDays: formDays,
        locationTag: formLocation,
        stressLevel: formStress,
      };
      await updateEvent(updated);
      setAllEvents((prev) => prev.map((e) => (e.id === editingEventId ? updated : e)));
    } else {
      const newEvent: CalendarEvent = {
        id: Date.now().toString(),
        name: formName.trim(),
        startTime: formStart,
        endTime: formEnd,
        repeatDays: formDays,
        locationTag: formLocation,
        stressLevel: formStress,
      };
      await addEvent(newEvent);
      setAllEvents((prev) => [...prev, newEvent]);
    }
    resetEventForm();
  };

  const handleDeleteEvent = async (id: string) => {
    await removeEvent(id);
    setAllEvents((prev) => prev.filter((e) => e.id !== id));
    if (editingEventId === id) resetEventForm();
  };

  return (
    <SafeAreaView style={s.safe}>
      <ScrollView style={s.scroll} contentContainerStyle={s.content}>
        <Text style={s.title}>Today · {dayName}, {today.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</Text>

        {/* ── Context chips (no emoji, text only) ── */}
        <View style={s.chipRow}>
          <View style={s.chipTeal}>
            <Text style={s.chipTealText}>Current Location: {LOCATION_LABELS[location]}</Text>
          </View>
          <View style={s.chipGrey}>
            <Text style={s.chipGreyText}>Current Stationary Minutes: {stationaryMin}m</Text>
          </View>
          {appId !== 'none' && (
            <View style={s.chipBlue}>
              <Text style={s.chipBlueText}>
                {appLabel(appId)} · {formatAppDuration(appOpenMin)}
              </Text>
            </View>
          )}
        </View>

        {/* ── Stats cards ── */}
        <View style={s.statsRow}>
          <View style={s.statCard}>
            <Text style={s.statValue}>{stats.total}</Text>
            <Text style={s.statLabel}>Nudges sent</Text>
          </View>
          <View style={s.statCard}>
            <Text style={s.statValue}>{adherence}%</Text>
            <Text style={s.statLabel}>Adherence</Text>
          </View>
        </View>

        <View style={s.divider} />

        {/* ── Sensors ── */}
        <Text style={s.sectionLabel}>Sensors</Text>
        <View style={s.sensorList}>
          <SensorRow
            active={location !== 'other'}
            label={`Location · ${location === 'other' ? 'Outside zones' : `Inside ${LOCATION_LABELS[location]} geofence`}`}
          />
          <SensorRow
            active={stationaryMin > 0}
            label={`Accelerometer · ${stationaryMin > 0 ? `stationary ${stationaryMin}m` : 'no stationary time'}`}
          />
          <SensorRow
            active={appId !== 'none'}
            label={
              appId !== 'none'
                ? `App usage · ${appLabel(appId)} ${formatAppDuration(appOpenMin)}`
                : 'App usage · no work app detected'
            }
          />
          <SensorRow
            active={nextEventMin <= 60}
            label={
              nextEventName
                ? `Calendar · ${nextEventName} in ${nextEventMin} min`
                : 'Calendar · no upcoming events'
            }
          />
          <SensorRow
            active={micActive}
            label={`Microphone · ${micActive ? 'listening' : 'off'}`}
          />
        </View>

        {/* ── Work session log ── */}
        <View style={s.workSessionCard}>
          {appId === 'none' ? (
            <>
              <Text style={s.workSessionLabel}>Log work session</Text>
              <View style={s.workSessionBtnRow}>
                <TouchableOpacity
                  style={s.workSessionBtn}
                  onPress={() => handleStartWorkSession('com.adobe.reader')}
                >
                  <Text style={s.workSessionBtnText}>PDF</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={s.workSessionBtn}
                  onPress={() => handleStartWorkSession('com.jetbrains.rider')}
                >
                  <Text style={s.workSessionBtnText}>IDE</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={s.workSessionBtn}
                  onPress={() => handleStartWorkSession('com.microsoft.Word')}
                >
                  <Text style={s.workSessionBtnText}>Writing</Text>
                </TouchableOpacity>
              </View>
            </>
          ) : (
            <View style={s.workSessionActive}>
              <View>
                <Text style={s.workSessionActiveLabel}>Work session active</Text>
                <Text style={s.workSessionActiveDetail}>
                  {appLabel(appId)} · {formatAppDuration(appOpenMin)}
                </Text>
              </View>
              <TouchableOpacity
                style={s.workSessionEndBtn}
                onPress={handleEndWorkSession}
              >
                <Text style={s.workSessionEndText}>End</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        <View style={s.divider} />

        {/* ── Today schedule ── */}
        <View style={s.scheduleHeader}>
          <Text style={s.sectionLabel}>Today{"'"}s schedule</Text>
          {!showEventForm && (
            <TouchableOpacity onPress={() => { resetEventForm(); setShowEventForm(true); }}>
              <Text style={s.addEventLink}>+ Add</Text>
            </TouchableOpacity>
          )}
        </View>

        {todayEvents.length > 0 ? (
          <View style={s.eventList}>
            {todayEvents.map((ev) => {
              const status = getEventStatus(ev);
              const stress = STRESS_DISPLAY[ev.stressLevel];
              return (
                <TouchableOpacity
                  key={ev.id}
                  style={[
                    s.eventCard,
                    status === 'active' && s.eventCardActive,
                    status === 'passed' && s.eventCardPassed,
                  ]}
                  onPress={() => openEditForm(ev)}
                  activeOpacity={0.7}
                >
                  <View style={s.eventCardHeader}>
                    <View style={s.eventCardLeft}>
                      <View style={[
                        s.eventStatusDot,
                        status === 'active' && s.eventDotActive,
                        status === 'upcoming' && s.eventDotUpcoming,
                        status === 'passed' && s.eventDotPassed,
                      ]} />
                      <Text style={[
                        s.eventCardName,
                        status === 'passed' && s.eventCardNamePassed,
                      ]}>
                        {ev.name}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => handleDeleteEvent(ev.id)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={s.eventDeleteBtn}>×</Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={s.eventCardTime}>
                    {ev.startTime} – {ev.endTime}
                    {status === 'active' ? '  · Now' : ''}
                    {status === 'upcoming' ? `  · in ${(() => {
                      const [sh, sm] = ev.startTime.split(':').map(Number);
                      const now = new Date();
                      return sh * 60 + sm - (now.getHours() * 60 + now.getMinutes());
                    })()} min` : ''}
                  </Text>
                  <View style={s.eventChipRow}>
                    <View style={[s.eventStressChip, { backgroundColor: stress.bg }]}>
                      <Text style={[s.eventStressText, { color: stress.color }]}>
                        {stress.label} stress
                      </Text>
                    </View>
                    {ev.locationTag && (
                      <View style={s.eventLocChip}>
                        <Text style={s.eventLocText}>
                          {LOCATION_LABELS[ev.locationTag]}
                        </Text>
                      </View>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <Text style={s.noEventsText}>No events scheduled today</Text>
        )}

        {/* ── Event form (add / edit) ── */}
        {showEventForm && (
          <View style={s.formCard}>
            <Text style={s.formTitle}>
              {editingEventId ? 'Edit event' : 'Add event'}
            </Text>

            <TextInput
              style={s.formInput}
              placeholder="Event name"
              placeholderTextColor={Colors.textMuted}
              value={formName}
              onChangeText={setFormName}
            />

            <View style={s.formTimeRow}>
              <View style={s.formTimeField}>
                <Text style={s.formLabel}>Start</Text>
                <TextInput
                  style={s.formInput}
                  placeholder="09:00"
                  placeholderTextColor={Colors.textMuted}
                  value={formStart}
                  onChangeText={setFormStart}
                />
              </View>
              <View style={s.formTimeField}>
                <Text style={s.formLabel}>End</Text>
                <TextInput
                  style={s.formInput}
                  placeholder="10:00"
                  placeholderTextColor={Colors.textMuted}
                  value={formEnd}
                  onChangeText={setFormEnd}
                />
              </View>
            </View>

            <Text style={s.formLabel}>Repeats</Text>
            <View style={s.formDayRow}>
              {DAYS_SHORT.map((day, i) => (
                <TouchableOpacity
                  key={i}
                  style={[
                    s.formDayChip,
                    formDays.includes(i) && s.formDayChipSelected,
                  ]}
                  onPress={() => toggleFormDay(i)}
                >
                  <Text
                    style={[
                      s.formDayText,
                      formDays.includes(i) && s.formDayTextSelected,
                    ]}
                  >
                    {DAY_LETTERS[i]}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={s.formLabel}>Location</Text>
            <View style={s.formOptionRow}>
              {([undefined, 'library', 'cafe', 'lecture_hall'] as (LocationId | undefined)[]).map((loc) => (
                <TouchableOpacity
                  key={loc ?? 'none'}
                  style={[
                    s.formOptionBtn,
                    formLocation === loc && s.formOptionBtnActive,
                  ]}
                  onPress={() => setFormLocation(loc)}
                >
                  <Text
                    style={[
                      s.formOptionText,
                      formLocation === loc && s.formOptionTextActive,
                    ]}
                  >
                    {loc === 'library' ? 'Lib' : loc === 'cafe' ? 'Café' : loc === 'lecture_hall' ? 'Hall' : 'None'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={s.formLabel}>Stress level</Text>
            <View style={s.formOptionRow}>
              {(['low', 'med', 'high'] as StressLevel[]).map((level) => {
                const sd = STRESS_DISPLAY[level];
                return (
                  <TouchableOpacity
                    key={level}
                    style={[
                      s.formOptionBtn,
                      formStress === level && { backgroundColor: sd.bg, borderColor: sd.color },
                    ]}
                    onPress={() => setFormStress(level)}
                  >
                    <Text
                      style={[
                        s.formOptionText,
                        formStress === level && { color: sd.color, fontWeight: '500' as const },
                      ]}
                    >
                      {sd.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity style={s.formSaveBtn} onPress={handleSaveEvent}>
              <Text style={s.formSaveBtnText}>
                {editingEventId ? 'Update' : 'Save'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.formCancelBtn} onPress={resetEventForm}>
              <Text style={s.formCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={s.divider} />

        {/* ── Campus zones map ── */}
        <Text style={s.sectionLabel}>Campus zones</Text>
        {isExpoGo ? (
          <View style={[s.mapContainer, s.mapFallback]}>
            <Text style={s.mapFallbackText}>
              Map requires a development build
            </Text>
            <Text style={s.mapFallbackSub}>
              Run &quot;npx expo run:android&quot; to enable maps
            </Text>
          </View>
        ) : (
        <View style={s.mapContainer}>
          <MapView
            ref={mapRef}
            style={s.map}
            provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
            initialRegion={{
              latitude: userCoords?.lat ?? GEOFENCES[0].lat,
              longitude: userCoords?.lng ?? GEOFENCES[0].lng,
              latitudeDelta: 0.006,
              longitudeDelta: 0.006,
            }}
            showsMyLocationButton={false}
            showsCompass={false}
            scrollEnabled
            zoomEnabled
            rotateEnabled={false}
            pitchEnabled={false}
            mapType="standard"
          >
            {/* Geofence zones */}
            {GEOFENCES.map((gf) => {
              const isActive = location === gf.id;
              const zoneColor =
                gf.id === 'library' ? Colors.teal
                : gf.id === 'cafe' ? Colors.amber
                : Colors.primary;
              return (
                <React.Fragment key={gf.id}>
                  <Circle
                    center={{ latitude: gf.lat, longitude: gf.lng }}
                    radius={gf.radius}
                    strokeColor={zoneColor}
                    strokeWidth={isActive ? 2.5 : 1.5}
                    fillColor={
                      isActive
                        ? `${zoneColor}30`
                        : `${zoneColor}15`
                    }
                  />
                  <Marker
                    coordinate={{ latitude: gf.lat, longitude: gf.lng }}
                    anchor={{ x: 0.5, y: 0.5 }}
                  >
                    <View style={[
                      s.mapMarkerBubble,
                      { backgroundColor: isActive ? zoneColor : Colors.surface,
                        borderColor: zoneColor },
                    ]}>
                      <Text style={[
                        s.mapMarkerText,
                        { color: isActive ? '#fff' : zoneColor },
                      ]}>
                        {gf.id === 'library' ? 'Lib' : gf.id === 'cafe' ? 'Café' : 'Hall'}
                      </Text>
                    </View>
                    <Callout tooltip>
                      <View style={s.calloutBox}>
                        <Text style={s.calloutTitle}>
                          {LOCATION_LABELS[gf.id]}
                        </Text>
                        <Text style={s.calloutDetail}>
                          {isActive ? 'You are here' : 'Outside zone'}
                        </Text>
                        <Text style={s.calloutDetail}>
                          Radius: {gf.radius}m
                        </Text>
                      </View>
                    </Callout>
                  </Marker>
                </React.Fragment>
              );
            })}

            {/* User's live location */}
            {userCoords && (
              <Marker
                coordinate={{ latitude: userCoords.lat, longitude: userCoords.lng }}
                anchor={{ x: 0.5, y: 0.5 }}
              >
                <View style={s.userMarkerOuter}>
                  <View style={s.userMarkerInner} />
                </View>
                <Callout tooltip>
                  <View style={s.calloutBox}>
                    <Text style={s.calloutTitle}>Your location</Text>
                    <Text style={s.calloutDetail}>
                      {location === 'other'
                        ? 'Outside all zones'
                        : `Inside ${LOCATION_LABELS[location]}`}
                    </Text>
                  </View>
                </Callout>
              </Marker>
            )}
          </MapView>
        </View>
        )}

        {/* ── Location list ── */}
        <View style={s.locationList}>
          <LocationRow
            label="Library"
            dotColor={Colors.teal}
            active={location === 'library'}
          />
          <LocationRow
            label="Café"
            dotColor={Colors.amber}
            active={location === 'cafe'}
          />
          <LocationRow
            label="Lecture Hall"
            dotColor={Colors.primary}
            active={location === 'lecture_hall'}
          />
        </View>

        <View style={s.divider} />

        {/* ── Nudge eligibility banner ── */}
        <View style={[s.banner, isEligible ? s.bannerOpen : s.bannerSuppressed]}>
          <Text
            style={[
              s.bannerText,
              isEligible ? s.bannerTextOpen : s.bannerTextSuppressed,
            ]}
          >
            {nudgeStatus}
          </Text>
        </View>

        {/* ── Navigation ── */}
        <View style={s.navRow}>
          <TouchableOpacity
            style={s.navBtn}
            onPress={() => router.push('/history')}
          >
            <Text style={s.navBtnText}>History</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.navBtn, s.navBtnTeal]}
            onPress={() => router.push('/nudge')}
          >
            <Text style={[s.navBtnText, s.navBtnTextTeal]}>Test nudge</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// ─── Sub-components ───

function SensorRow({ active, label }: { active: boolean; label: string }) {
  return (
    <View style={s.sensorRow}>
      <View style={[s.sensorDot, active ? s.dotOn : s.dotOff]} />
      <Text style={s.sensorText}>{label}</Text>
    </View>
  );
}

function LocationRow({
  label,
  dotColor,
  active,
}: {
  label: string;
  dotColor: string;
  active: boolean;
}) {
  return (
    <View style={[s.locRow, active && s.locRowActive]}>
      <View style={[s.locDot, { backgroundColor: dotColor }]} />
      <Text style={[s.locName, active && s.locNameActive]}>{label}</Text>
      <Text style={active ? s.locStatusActive : s.locStatusInactive}>
        {active ? 'Inside' : 'Outside'}
      </Text>
    </View>
  );
}

// ─── Styles ───

const s = StyleSheet.create({
  // Layout
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, paddingBottom: 40 },

  // Header
  title: {
    fontSize: Font.lg,
    fontWeight: '600',
    color: Colors.textDark,
    marginBottom: Spacing.sm,
  },

  // Context chips — text only, no emoji
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginBottom: Spacing.md,
  },
  chipTeal: {
    backgroundColor: '#E1F5EE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  chipTealText: {
    fontSize: Font.sm,
    fontWeight: '500',
    color: '#085041',
  },
  chipGrey: {
    backgroundColor: '#F1EFE8',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  chipGreyText: {
    fontSize: Font.sm,
    fontWeight: '500',
    color: '#5F5E5A',
  },
  chipBlue: {
    backgroundColor: Colors.blueLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  chipBlueText: {
    fontSize: Font.sm,
    fontWeight: '500',
    color: Colors.blueDark,
  },

  // Stats cards
  statsRow: { flexDirection: 'row', gap: 8, marginBottom: Spacing.md },
  statCard: {
    flex: 1,
    backgroundColor: '#F8F7F3',
    borderRadius: 8,
    padding: 12,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '500',
    color: Colors.textDark,
  },
  statLabel: {
    fontSize: Font.sm,
    color: Colors.textMuted,
  },

  // Divider
  divider: {
    height: 0.5,
    backgroundColor: Colors.border,
    marginVertical: Spacing.md,
  },

  // Section labels
  sectionLabel: {
    fontSize: Font.sm,
    color: Colors.textMuted,
    marginBottom: Spacing.sm,
  },

  // Sensor rows
  sensorList: { gap: 4, paddingLeft: 12 },
  sensorRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sensorDot: { width: 6, height: 6, borderRadius: 3 },
  dotOn: { backgroundColor: Colors.teal },
  dotOff: { backgroundColor: Colors.border },
  sensorText: { fontSize: Font.sm, color: Colors.textMuted },

  // Schedule header
  scheduleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  addEventLink: {
    fontSize: Font.sm,
    fontWeight: '500',
    color: Colors.tealDark,
  },

  // Event list
  eventList: { gap: 6, marginBottom: Spacing.sm },
  eventCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  eventCardActive: {
    borderColor: Colors.teal,
    borderWidth: 1.5,
    backgroundColor: Colors.tealLight,
  },
  eventCardPassed: { opacity: 0.5 },
  eventCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  eventCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  eventStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  eventDotActive: { backgroundColor: Colors.teal },
  eventDotUpcoming: { backgroundColor: Colors.amber },
  eventDotPassed: { backgroundColor: Colors.border },
  eventCardName: {
    fontSize: Font.md,
    fontWeight: '500',
    color: Colors.textDark,
  },
  eventCardNamePassed: { color: Colors.textMuted },
  eventDeleteBtn: {
    fontSize: 18,
    color: Colors.textMuted,
    paddingHorizontal: 4,
  },
  eventCardTime: {
    fontSize: Font.sm,
    color: Colors.textMuted,
    marginTop: 2,
    paddingLeft: 12,
  },
  eventChipRow: {
    flexDirection: 'row',
    gap: 4,
    marginTop: 4,
    paddingLeft: 12,
  },
  eventStressChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.sm,
  },
  eventStressText: { fontSize: Font.sm },
  eventLocChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.sm,
    backgroundColor: Colors.greyLight,
  },
  eventLocText: { fontSize: Font.sm, color: Colors.grey },
  noEventsText: {
    fontSize: Font.sm,
    color: Colors.textMuted,
    marginBottom: Spacing.sm,
  },

  // Event form
  formCard: {
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    marginTop: Spacing.sm,
  },
  formTitle: {
    fontSize: Font.sm,
    fontWeight: '500',
    color: Colors.textMuted,
    marginBottom: Spacing.sm,
  },
  formInput: {
    backgroundColor: Colors.background,
    borderWidth: 0.5,
    borderColor: Colors.border,
    borderRadius: 5,
    padding: Spacing.sm,
    fontSize: Font.sm,
    color: Colors.textDark,
  },
  formLabel: {
    fontSize: Font.sm,
    color: Colors.textMuted,
    marginBottom: 4,
    marginTop: Spacing.sm,
  },
  formTimeRow: { flexDirection: 'row', gap: Spacing.sm },
  formTimeField: { flex: 1 },
  formDayRow: { flexDirection: 'row', gap: 4 },
  formDayChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: 5,
    borderWidth: 0.5,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
  },
  formDayChipSelected: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  formDayText: { fontSize: Font.sm, color: Colors.textMuted },
  formDayTextSelected: { color: '#fff', fontWeight: '500' },
  formOptionRow: { flexDirection: 'row', gap: 4 },
  formOptionBtn: {
    flex: 1,
    borderRadius: 5,
    padding: 6,
    alignItems: 'center',
    borderWidth: 0.5,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
  },
  formOptionBtnActive: {
    backgroundColor: Colors.purpleLight,
    borderColor: Colors.primary,
  },
  formOptionText: { fontSize: Font.sm, color: Colors.textMuted },
  formOptionTextActive: { color: Colors.purpleDark, fontWeight: '500' },
  formSaveBtn: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.sm,
    padding: 12,
    alignItems: 'center',
    marginTop: Spacing.md,
  },
  formSaveBtnText: { color: '#fff', fontSize: Font.sm, fontWeight: '500' },
  formCancelBtn: {
    padding: 10,
    alignItems: 'center',
    marginTop: Spacing.xs,
  },
  formCancelText: { color: Colors.textMuted, fontSize: Font.sm },

  // Campus zones map
  mapContainer: {
    borderRadius: Radius.md,
    overflow: 'hidden',
    borderWidth: 0.5,
    borderColor: Colors.border,
    marginBottom: Spacing.sm,
  },
  map: {
    width: '100%',
    height: 200,
  },
  mapFallback: {
    height: 200,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.greyLight,
  },
  mapFallbackText: {
    fontSize: Font.md,
    fontWeight: '500',
    color: Colors.textMuted,
  },
  mapFallbackSub: {
    fontSize: Font.sm,
    color: Colors.textMuted,
    marginTop: 4,
  },
  mapMarkerBubble: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: Radius.sm,
    borderWidth: 1.5,
  },
  mapMarkerText: {
    fontSize: Font.sm,
    fontWeight: '600',
  },
  calloutBox: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    minWidth: 120,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 4,
  },
  calloutTitle: {
    fontSize: Font.md,
    fontWeight: '600',
    color: Colors.textDark,
    marginBottom: 2,
  },
  calloutDetail: {
    fontSize: Font.sm,
    color: Colors.textMuted,
    lineHeight: 15,
  },
  userMarkerOuter: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(66,133,244,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userMarkerInner: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#4285F4',
    borderWidth: 2,
    borderColor: '#fff',
  },

  // Location list
  locationList: { gap: 4, marginBottom: 0 },
  locRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: Radius.sm,
  },
  locRowActive: {
    backgroundColor: Colors.tealLight,
  },
  locDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  locName: {
    flex: 1,
    fontSize: Font.sm,
    fontWeight: '500',
    color: Colors.textDark,
  },
  locNameActive: {
    color: Colors.tealDark,
  },
  locStatusActive: {
    fontSize: Font.sm,
    color: '#0F6E56',
  },
  locStatusInactive: {
    fontSize: Font.sm,
    color: Colors.textMuted,
  },

  // Nudge eligibility banner
  banner: {
    borderRadius: 7,
    padding: Spacing.sm,
    marginBottom: Spacing.md,
  },
  bannerOpen: { backgroundColor: Colors.amberLight },
  bannerSuppressed: { backgroundColor: Colors.greyLight },
  bannerText: { fontSize: Font.sm, lineHeight: 16 },
  bannerTextOpen: { color: Colors.amberDark },
  bannerTextSuppressed: { color: Colors.grey },

  // Work session card
  workSessionCard: {
    marginTop: Spacing.sm,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  workSessionLabel: {
    fontSize: Font.sm,
    color: Colors.textMuted,
    marginBottom: Spacing.xs,
  },
  workSessionBtnRow: {
    flexDirection: 'row',
    gap: 6,
  },
  workSessionBtn: {
    flex: 1,
    borderRadius: Radius.sm,
    paddingVertical: 7,
    alignItems: 'center',
    backgroundColor: Colors.background,
    borderWidth: 0.5,
    borderColor: Colors.border,
  },
  workSessionBtnText: {
    fontSize: Font.sm,
    fontWeight: '500' as const,
    color: Colors.textDark,
  },
  workSessionActive: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  workSessionActiveLabel: {
    fontSize: Font.sm,
    fontWeight: '500' as const,
    color: Colors.tealDark,
  },
  workSessionActiveDetail: {
    fontSize: Font.sm,
    color: Colors.textMuted,
    marginTop: 1,
  },
  workSessionEndBtn: {
    backgroundColor: Colors.greyLight,
    borderRadius: Radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  workSessionEndText: {
    fontSize: Font.sm,
    fontWeight: '500' as const,
    color: Colors.grey,
  },

  // Navigation buttons
  navRow: { flexDirection: 'row', gap: 8 },
  navBtn: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 0.5,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    padding: 12,
    alignItems: 'center',
  },
  navBtnTeal: {
    backgroundColor: Colors.tealLight,
    borderColor: Colors.tealLight,
  },
  navBtnText: {
    fontSize: Font.sm,
    fontWeight: '500',
    color: Colors.textDark,
  },
  navBtnTextTeal: {
    color: Colors.tealDark,
  },
});
