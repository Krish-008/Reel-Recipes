// Reddit-style anonymous names: Adjective-Food-1234
const ADJ = [
  "Spicy", "Crispy", "Fluffy", "Tangy", "Sleepy", "Sneaky", "Golden", "Saucy",
  "Zesty", "Smoky", "Cheesy", "Toasty", "Mellow", "Bubbly", "Peppery", "Buttery",
  "Sizzling", "Hungry", "Sticky", "Chilly",
];
const FOOD = [
  "Dosa", "Ramen", "Mochi", "Samosa", "Taco", "Dumpling", "Biryani", "Onigiri",
  "Paneer", "Gnocchi", "Bao", "Churro", "Idli", "Pakora", "Udon", "Kimchi",
  "Vada", "Tempura", "Falafel", "Pretzel",
];

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

export function randomAlias(): string {
  return `${pick(ADJ)}-${pick(FOOD)}-${1000 + Math.floor(Math.random() * 9000)}`;
}