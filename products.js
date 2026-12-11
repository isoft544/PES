window.PESNICOM_USE_CASES = [
  {
    id: "streaming",
    label: "Streaming (Netflix, Spotify, etc.)",
    short: "Streaming",
    image: "https://images.unsplash.com/photo-1574375927938-d5a98e8ffe85?w=800&h=600&fit=crop&q=80"
  },
  {
    id: "dstv",
    label: "TV & Cable (DStv, GOtv)",
    short: "DStv / GOtv",
    image: "https://images.unsplash.com/photo-1593359677879-a4bb92f829d1?w=800&h=600&fit=crop&q=80"
  },
  {
    id: "shopping",
    label: "Supermarket & everyday shopping",
    short: "Shopping",
    image: "https://images.unsplash.com/photo-1555529669-e69e7aa0ba9a?w=500&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D&fit=crop&q=80"
  },
  {
    id: "travel",
    label: "Travel & transport",
    short: "Travel",
    image: "https://images.unsplash.com/photo-1436491865332-7a61a109cc05?w=800&h=600&fit=crop&q=80"
  },
  {
    id: "bills",
    label: "Bills, airtime & data",
    short: "Bills",
    image: "https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?w=800&h=600&fit=crop&q=80"
  },
  {
    id: "food",
    label: "Food & dining",
    short: "Food",
    image: "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?w=800&h=600&fit=crop&q=80"
  },
  {
    id: "fashion",
    label: "Fashion & lifestyle",
    short: "Fashion",
    image: "https://images.unsplash.com/photo-1792058630242-5393d8b7cbaf?w=500&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=NHwxMjA3fDA%3D&fit=crop&q=80"
  },
  {
    id: "general",
    label: "General spending",
    short: "General",
    image: "https://images.unsplash.com/photo-1556740714-a8395b3bf30f?w=800&h=600&fit=crop&q=80"
  }
];

/* Legacy alias so older helpers do not break */
window.PESNICOM_PRODUCTS = window.PESNICOM_USE_CASES.map((u, i) => ({
  id: i + 1,
  name: u.short,
  value: 5000,
  fee: 0,
  category: u.id,
  type: u.label,
  use: u.short,
  detail: u.label,
  image: u.image
}));
