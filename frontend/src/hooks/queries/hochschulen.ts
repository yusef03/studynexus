"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ExamRegulationResponse, FacultyResponse, ProgramResponse, UniversityResponse } from "@/types/study";

function useListe<T>(pfad: string | null) {
  return useQuery({
    queryKey: ["hochschulen", pfad],
    queryFn: () => api<T[]>(pfad!),
    enabled: pfad !== null,
    staleTime: 10 * 60 * 1000,
  });
}

export const useUniversities = () => useListe<UniversityResponse>("universities");
export const useFaculties = (uni: string) => useListe<FacultyResponse>(uni ? `universities/${uni}/faculties` : null);
export const usePrograms = (fakultaet: string) => useListe<ProgramResponse>(fakultaet ? `faculties/${fakultaet}/programs` : null);
export const useExamRegulations = (studiengang: string) =>
  useListe<ExamRegulationResponse>(studiengang ? `programs/${studiengang}/exam-regulations` : null);
