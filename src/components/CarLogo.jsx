// The first letter of the make. The makers' own logos used to be fetched from an
// outside address: they are other companies' trademarks, and every visit told that
// address which car the reader drives.
export default function CarLogo({ make }) {
  const letter = String(make || '').trim().charAt(0).toUpperCase()
  return <span className="car-fallback" aria-hidden="true">{letter || '🚗'}</span>
}
