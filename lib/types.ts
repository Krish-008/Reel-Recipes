export type Recipe = {
  isRecipe: boolean;
  title: string;
  summary: string;
  cuisine: string; // folder, e.g. "Indian"
  region: string; // sub-folder, e.g. "Tamil Nadu" or "General"
  servings: string | null;
  time: string | null;
  ingredients: string[];
  steps: string[];
  notes: string | null;
};

export type Saved = {
  id: string;
  ownerId: string; // Firebase uid (never shown in the UI)
  ownerAlias: string; // public random name, e.g. "Spicy-Dosa-4821"
  url: string;
  author: string | null;
  thumbnail: string | null;
  caption: string;
  savedAt: string;
  recipe: Recipe;
};

export type Me = { alias: string; isAdmin: boolean };