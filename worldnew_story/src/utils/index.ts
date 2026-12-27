import { news } from "@/types"

export const removeDuplicateData = (articles:any) => {
  const articlesArray = articles?.articles || [];
  const filterArticles = articlesArray.filter(article => article?.source.id !== null);
  return filterArticles;
}