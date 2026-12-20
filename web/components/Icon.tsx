const paths = {
  pin: "M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  down: "m5 9 7 7 7-7",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  moon: "M20.8 14.1A9 9 0 0 1 9.9 3.2 9 9 0 1 0 20.8 14.1Z",
  home: "M3 10 12 3l9 7v11h-6v-7H9v7H3Z",
  fields: "M2 20Q10 11 22 12M8 21Q15 15 22 16M16 21l6-2M2 14l5 1M12 12V8Q12 3 20 3Q19 9 12 9M12 11Q4 11 4 5Q11 5 12 11",
  map: "M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2ZM9 3v16m6 2V5",
  profile: "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 0 1 16 0Z",
  guide: "M3 4q5-2 9 1 4-3 9-1v15q-5-2-9 1-4-3-9-1ZM12 5v15",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  menu: "M3 6h18M3 12h18M3 18h18",
  spark: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6",
  chat: "M4 5h16v11H9l-5 4Z M8 9h8M8 12h5",
  send: "M4 12 20 4l-6 16-3-7Z M11 13l9-9",
  close: "M6 6l12 12M18 6 6 18",
  mic: "M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0ZM5 10a7 7 0 0 0 14 0M12 17v4M9 21h6",
};
export default function Icon({ name }: { name: keyof typeof paths }) {
  return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}
