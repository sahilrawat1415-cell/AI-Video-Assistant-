export function Artwork({ index }) {
  return (
    <svg
      className="art"
      viewBox="0 0 100 100"
      fill="none"
      stroke="#171d30"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {index === 0 ? (
        <>
          <circle cx="26" cy="30" r="11" fill="#ffbd29" />
          <path d="M49 44V12l24 6-24 8" fill="#ff7249" />
          <path d="m6 80 21-34 18 23 22-22 26 33Z" fill="#fff8ec" />
          <path d="m20 80 29-50 32 50Z" fill="#2151df" />
          <path d="m49 30-13 22 10-1 5 7 4-7 8 1Z" fill="white" />
          <path d="M4 80h91M79 27v9m-5-5h10" />
        </>
      ) : index === 1 ? (
        <>
          <path d="M30 18v-6m-11 9-6-6m0 17-7-1m73-1v-9m-5 4h10" />
          <path d="m12 36 56-6q6-1 7 5l5 38-65 6-6-37q0-5 3-6" fill="#2755df" />
          <path d="m16 42 52-5 4 29-51 5Z" fill="white" />
          <path d="m16 78 64-6 13 6-61 8q-8 2-16-8Z" fill="#fff" />
          <path d="M28 51l12-1m-11 8 17-2" stroke="#2251e4" />
          <path
            d="M60 10q-1 19-18 23 17 2 19 20 1-17 16-21-14-2-17-22Z"
            fill="#ffc22d"
          />
        </>
      ) : (
        <>
          <path d="M85 47q15 17-1 29l3 12-15-7q-26 4-29-19Z" fill="#2657e9" />
          <path
            d="M12 44C12 11 76 6 80 40Q83 67 45 67L24 80l3-16Q12 57 12 44Z"
            fill="#fffaf0"
          />
          <path
            d="M31 43v4m7-10v15m8-21v25m8-19v15m7-10v4"
            stroke="#174be6"
            strokeWidth="4"
          />
          <path d="m78 21 7-8m-1 17 9-3M17 19v-9m-5 5h10" />
        </>
      )}
    </svg>
  );
}
