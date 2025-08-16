import React, { useState, useEffect } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithCustomToken, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, setDoc, onSnapshot } from 'firebase/firestore';
import { PlusCircle, Trash2, CalendarDays, CalendarCheck } from 'lucide-react';
import { cn } from './lib/utils';
import { Switch } from '@radix-ui/react-switch';
import * as Tooltip from '@radix-ui/react-tooltip';
import { v4 as uuidv4 } from 'uuid';

// Shadcn UI Button component
const Button = ({ children, className, ...props }) => (
  <button
    className={cn(
      "inline-flex items-center justify-center whitespace-nowrap rounded-full text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
      "bg-purple-500 text-white shadow-lg hover:bg-purple-600 active:scale-95 transition-transform duration-100",
      "h-10 px-6 py-2",
      className
    )}
    {...props}
  >
    {children}
  </button>
);

// Shadcn UI Card component
const Card = ({ className, children, ...props }) => (
  <div
    className={cn(
      "rounded-3xl border-4 border-gray-900 bg-yellow-200 text-gray-900 shadow-[8px_8px_0_0_#1a202c] transition-all duration-200 hover:shadow-[12px_12px_0_0_#1a202c]",
      className
    )}
    {...props}
  >
    {children}
  </div>
);

// Shadcn UI CardHeader component
const CardHeader = ({ className, children, ...props }) => (
  <div
    className={cn("flex flex-col space-y-2 p-6 md:p-8", className)}
    {...props}
  >
    {children}
  </div>
);

// Shadcn UI CardContent component
const CardContent = ({ className, children, ...props }) => (
  <div className={cn("p-6 pt-0 md:p-8 md:pt-0", className)} {...props}>
    {children}
  </div>
);

// Shadcn UI Input component
const Input = ({ className, ...props }) => (
  <input
    className={cn(
      "flex h-10 w-full rounded-xl border-2 border-gray-900 bg-white px-4 py-2 text-base font-medium shadow-[4px_4px_0_0_#1a202c] transition-colors placeholder:text-gray-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-400 disabled:cursor-not-allowed disabled:opacity-50",
      className
    )}
    {...props}
  />
);

// Main Application Component
const App = () => {
  const [weeklySchedule, setWeeklySchedule] = useState({});
  const [holidaySchedule, setHolidaySchedule] = useState({});
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [userId, setUserId] = useState(null);
  const [db, setDb] = useState(null);
  const [appId, setAppId] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  
  const initialTimeSlots = ["9:00 AM - 10:00 AM", "10:00 AM - 11:00 AM", "11:00 AM - 12:00 PM"];
  const [weeklyTimeSlots, setWeeklyTimeSlots] = useState(initialTimeSlots);
  const [holidayTimeSlots, setHolidayTimeSlots] = useState(initialTimeSlots);
  
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  // Firestore & Authentication Setup
  useEffect(() => {
    try {
      const firebaseConfig = typeof __firebase_config !== 'undefined'
        ? JSON.parse(__firebase_config)
        : null;
      const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
      setAppId(appId);

      if (firebaseConfig) {
        const app = initializeApp(firebaseConfig);
        const firestoreDb = getFirestore(app);
        const auth = getAuth(app);
        setDb(firestoreDb);

        // Sign in anonymously or with custom token
        const signIn = async () => {
          try {
            const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;
            if (initialAuthToken) {
              await signInWithCustomToken(auth, initialAuthToken);
            } else {
              await signInAnonymously(auth);
            }
          } catch (error) {
            console.error('Firebase authentication failed:', error);
          }
        };
        signIn();

        // Listen for auth state changes to get the user ID
        const unsubscribe = onAuthStateChanged(auth, (user) => {
          if (user) {
            setUserId(user.uid);
            setIsAuthReady(true);
          } else {
            setUserId(crypto.randomUUID()); // Anonymous ID for unauthenticated users
            setIsAuthReady(true);
          }
        });
        return () => unsubscribe();
      } else {
        console.error('Firebase config not found.');
      }
    } catch (error) {
      console.error('Error initializing Firebase:', error);
    }
  }, []);

  // Data fetching and real-time updates
  useEffect(() => {
    if (!db || !isAuthReady || !appId) return;

    // Path for public data
    const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'schedules', 'mainSchedule');

    const unsubscribe = onSnapshot(docRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setWeeklySchedule(data.weeklySchedule || {});
        setHolidaySchedule(data.holidaySchedule || {});
        setWeeklyTimeSlots(data.weeklyTimeSlots || initialTimeSlots);
        setHolidayTimeSlots(data.holidayTimeSlots || initialTimeSlots);
      } else {
        // If no data exists, initialize with empty schedules
        setWeeklySchedule({});
        setHolidaySchedule({});
        setWeeklyTimeSlots(initialTimeSlots);
        setHolidayTimeSlots(initialTimeSlots);
      }
    }, (error) => {
      console.error('Error fetching real-time data:', error);
    });

    return () => unsubscribe();
  }, [db, isAuthReady, appId]);

  // Function to save data to Firestore with exponential backoff
  const saveSchedule = async (weekly, holiday, weeklyTimes, holidayTimes) => {
    if (!db || !appId) {
      console.error("Database or App ID not ready.");
      return;
    }

    setIsSaving(true);
    let attempts = 0;
    const maxAttempts = 5;
    const baseDelay = 1000;

    const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'schedules', 'mainSchedule');

    const saveData = async () => {
      try {
        await setDoc(docRef, {
          weeklySchedule: weekly,
          holidaySchedule: holiday,
          weeklyTimeSlots: weeklyTimes,
          holidayTimeSlots: holidayTimes,
          lastUpdated: new Date()
        }, { merge: true });
      } catch (error) {
        if (attempts < maxAttempts) {
          const delay = baseDelay * Math.pow(2, attempts);
          attempts++;
          console.warn(`Firestore save failed, retrying in ${delay / 1000}s...`);
          setTimeout(saveData, delay);
        } else {
          console.error("Failed to save schedule after multiple retries:", error);
        }
      } finally {
        setIsSaving(false);
      }
    };

    saveData();
  };

  // Debounced handler for input changes
  const debounce = (func, delay) => {
    let timeout;
    return (...args) => {
      clearTimeout(timeout);
      timeout = setTimeout(() => func(...args), delay);
    };
  };

  const debouncedSave = debounce((weekly, holiday, weeklyTimes, holidayTimes) => {
    saveSchedule(weekly, holiday, weeklyTimes, holidayTimes);
  }, 1000);

  const handleWeeklyChange = (day, time, value) => {
    const newSchedule = {
      ...weeklySchedule,
      [day]: {
        ...(weeklySchedule[day] || {}),
        [time]: value,
      },
    };
    setWeeklySchedule(newSchedule);
    debouncedSave(newSchedule, holidaySchedule, weeklyTimeSlots, holidayTimeSlots);
  };

  const handleHolidayChange = (time, value) => {
    const newSchedule = {
      ...holidaySchedule,
      [time]: value,
    };
    setHolidaySchedule(newSchedule);
    debouncedSave(weeklySchedule, newSchedule, weeklyTimeSlots, holidayTimeSlots);
  };

  const handleAddWeeklyRow = () => {
    const newTimeSlot = `New Slot ${uuidv4().substring(0, 4)}`;
    const newWeeklyTimeSlots = [...weeklyTimeSlots, newTimeSlot];
    setWeeklyTimeSlots(newWeeklyTimeSlots);
    debouncedSave(weeklySchedule, holidaySchedule, newWeeklyTimeSlots, holidayTimeSlots);
  };

  const handleClearWeeklySchedule = () => {
    setWeeklySchedule({});
    debouncedSave({}, holidaySchedule, weeklyTimeSlots, holidayTimeSlots);
  };

  const handleAddHolidayRow = () => {
    const newTimeSlot = `New Slot ${uuidv4().substring(0, 4)}`;
    const newHolidayTimeSlots = [...holidayTimeSlots, newTimeSlot];
    setHolidayTimeSlots(newHolidayTimeSlots);
    debouncedSave(weeklySchedule, holidaySchedule, weeklyTimeSlots, newHolidayTimeSlots);
  };

  const handleClearHolidaySchedule = () => {
    setHolidaySchedule({});
    debouncedSave(weeklySchedule, {}, weeklyTimeSlots, holidayTimeSlots);
  };

  return (
    <div className="min-h-screen bg-pink-100 text-gray-900 p-4 md:p-8 font-baloo-bhai-2 antialiased relative overflow-hidden">
      {/* Cartoonish background image */}
      <div className="absolute inset-0 z-0 opacity-20">
        <img src="https://placehold.co/1920x1080/ffe4e6/4b5563?text=Sankalpa's+Schedule" alt="Cartoon background" className="w-full h-full object-cover" />
      </div>

      <div className="relative z-10 max-w-6xl mx-auto space-y-10">

        <header className="flex flex-col md:flex-row justify-between items-start md:items-center p-6 bg-yellow-300 rounded-3xl border-4 border-gray-900 shadow-[8px_8px_0_0_#1a202c] transition-all duration-200">
          <div className="flex items-center space-x-4 mb-4 md:mb-0">
            <span className="text-5xl md:text-6xl animate-pulse">🗓️</span>
            <div>
              <h1 className="text-3xl md:text-4xl font-extrabold tracking-tighter">Sankalpa's daily schedule</h1>
              <p className="text-sm text-gray-700 font-medium">Your real-time, shared schedule. User ID: <span className="font-mono text-xs p-1 bg-gray-100 rounded-lg">{userId}</span></p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <span className="text-sm font-bold text-gray-700">
              {isSaving ? "Saving..." : "Saved"}
            </span>
            <Tooltip.Provider>
                <Tooltip.Root>
                    <Tooltip.Trigger asChild>
                        <Switch disabled checked={!isSaving} className="peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-gray-900 transition-colors data-[state=checked]:bg-green-500 data-[state=unchecked]:bg-red-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50">
                            <span className="pointer-events-none block h-5 w-5 rounded-full bg-white shadow-lg ring-0 transition-transform data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0" />
                        </Switch>
                    </Tooltip.Trigger>
                    <Tooltip.Portal>
                        <Tooltip.Content side="top" className="z-50 overflow-hidden rounded-md border border-gray-900 bg-white px-3 py-1.5 text-sm shadow-lg animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95">
                            Automatic saving is enabled.
                        </Tooltip.Content>
                    </Tooltip.Portal>
                </Tooltip.Root>
            </Tooltip.Provider>
          </div>
        </header>

        {/* Weekly Schedule Card */}
        <Card className="hover:shadow-[12px_12px_0_0_#1a202c]">
          <CardHeader>
            <div className="flex items-center space-x-2 text-2xl font-bold text-gray-700">
              <span className="text-3xl">📅</span>
              <span>Weekly Schedule</span>
            </div>
            <p className="text-sm text-gray-600 font-medium">Click on any cell to edit. All changes are saved automatically.</p>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-xl border-4 border-gray-900">
              <table className="min-w-full text-sm text-left text-gray-500 bg-white">
                <thead className="text-xs text-gray-700 uppercase bg-blue-200 border-b-4 border-gray-900">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-extrabold text-lg text-gray-800">Time</th>
                    {days.map(day => (
                      <th key={day} scope="col" className="px-4 py-3 font-extrabold text-lg text-gray-800">{day}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {weeklyTimeSlots.map((time, index) => (
                    <tr key={index} className="bg-white border-b-2 border-gray-300 last:border-b-0">
                      <th scope="row" className="px-4 py-3 font-semibold text-gray-900 whitespace-nowrap">
                        <Input
                          className="!h-auto !py-2 !px-2 !text-base !font-semibold !bg-transparent !border-none !shadow-none !text-center w-36"
                          value={time}
                          onChange={(e) => {
                            const newTimeSlots = [...weeklyTimeSlots];
                            newTimeSlots[index] = e.target.value;
                            setWeeklyTimeSlots(newTimeSlots);
                            debouncedSave(weeklySchedule, holidaySchedule, newTimeSlots, holidayTimeSlots);
                          }}
                        />
                      </th>
                      {days.map(day => (
                        <td key={day} className="px-1 py-1">
                          <Input
                            className="!h-auto !py-2 !px-2 !text-base !bg-transparent !border-none !shadow-none !text-center"
                            value={weeklySchedule[day]?.[time] || ''}
                            onChange={(e) => handleWeeklyChange(day, time, e.target.value)}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col sm:flex-row space-y-4 sm:space-y-0 sm:space-x-4 mt-6">
                <Button onClick={handleAddWeeklyRow} className="bg-green-500 hover:bg-green-600">
                  <PlusCircle className="w-5 h-5 mr-2" /> Add Time Slot
                </Button>
                <Button onClick={handleClearWeeklySchedule} className="bg-red-500 hover:bg-red-600">
                  <Trash2 className="w-5 h-5 mr-2" /> Clear Schedule
                </Button>
            </div>
          </CardContent>
        </Card>

        {/* Holiday Schedule Card */}
        <Card className="hover:shadow-[12px_12px_0_0_#1a202c]">
          <CardHeader>
            <div className="flex items-center space-x-2 text-2xl font-bold text-gray-700">
              <span className="text-3xl">🎉</span>
              <span>Holiday Schedule</span>
            </div>
            <p className="text-sm text-gray-600 font-medium">Plan your tasks for a holiday here.</p>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-xl border-4 border-gray-900">
              <table className="min-w-full text-sm text-left text-gray-500 bg-white">
                <thead className="text-xs text-gray-700 uppercase bg-green-200 border-b-4 border-gray-900">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-extrabold text-lg text-gray-800">Time</th>
                    <th scope="col" className="px-4 py-3 font-extrabold text-lg text-gray-800">Holiday</th>
                  </tr>
                </thead>
                <tbody>
                  {holidayTimeSlots.map((time, index) => (
                    <tr key={index} className="bg-white border-b-2 border-gray-300 last:border-b-0">
                      <th scope="row" className="px-4 py-3 font-semibold text-gray-900 whitespace-nowrap">
                        <Input
                          className="!h-auto !py-2 !px-2 !text-base !font-semibold !bg-transparent !border-none !shadow-none !text-center w-36"
                          value={time}
                          onChange={(e) => {
                            const newTimeSlots = [...holidayTimeSlots];
                            newTimeSlots[index] = e.target.value;
                            setHolidayTimeSlots(newTimeSlots);
                            debouncedSave(weeklySchedule, holidaySchedule, weeklyTimeSlots, newHolidayTimeSlots);
                          }}
                        />
                      </th>
                      <td className="px-1 py-1">
                        <Input
                          className="!h-auto !py-2 !px-2 !text-base !bg-transparent !border-none !shadow-none !text-center"
                          value={holidaySchedule[time] || ''}
                          onChange={(e) => handleHolidayChange(time, e.target.value)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col sm:flex-row space-y-4 sm:space-y-0 sm:space-x-4 mt-6">
                <Button onClick={handleAddHolidayRow} className="bg-green-500 hover:bg-green-600">
                  <PlusCircle className="w-5 h-5 mr-2" /> Add Time Slot
                </Button>
                <Button onClick={handleClearHolidaySchedule} className="bg-red-500 hover:bg-red-600">
                  <Trash2 className="w-5 h-5 mr-2" /> Clear Schedule
                </Button>
            </div>
          </CardContent>
        </Card>

      </div>
    </div>
  );
};

export default App;
