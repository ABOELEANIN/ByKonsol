/** The ByKonsol mark shown on the sign-in, registration and password pages */
export const BykMark = () => (
  <svg width="64" height="64" viewBox="0 0 80 80" fill="none" direction="ltr" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bykGL" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#38BDF8" />
        <stop offset="50%" stopColor="#6366F1" />
        <stop offset="100%" stopColor="#A855F7" />
      </linearGradient>
    </defs>
    <rect width="80" height="80" rx="10" fill="#06080D" stroke="#0E1420" strokeWidth="1" />
    <text x="20" y="63" fontFamily="'Poppins',sans-serif" fontWeight="900" fontSize="76" fill="url(#bykGL)">
      K
    </text>
    <text
      x="3"
      y="73"
      fontFamily="'Poppins',sans-serif"
      fontWeight="900"
      fontSize="15"
      fill="#FFFFFF"
      letterSpacing="2"
      className="notranslate"
    >
      By
    </text>
  </svg>
)
