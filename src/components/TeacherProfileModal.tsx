import React from 'react';
import type { TeacherProfile } from '../lib/types.ts';

interface TeacherProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  instructorName: string;
  teacherProfile: TeacherProfile | null;
  loading?: boolean;
  classTitle?: string;
  onEditIfOwner?: () => void;
  isOwner?: boolean;
}

export const TeacherProfileModal: React.FC<TeacherProfileModalProps> = ({
  isOpen,
  onClose,
  instructorName,
  teacherProfile,
  loading = false,
  classTitle,
  onEditIfOwner,
  isOwner = false,
}) => {
  if (!isOpen) return null;

  const displayName = teacherProfile?.displayName || instructorName || 'Course Instructor';
  const avatarUrl = teacherProfile?.photoURL;
  const teaches = teacherProfile?.teaches?.trim();
  const bio = teacherProfile?.bio?.trim();
  const studentAdvice = teacherProfile?.studentAdvice?.trim();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Banner */}
        <div className="relative bg-gradient-to-r from-indigo-900/60 via-purple-900/40 to-slate-900 p-6 border-b border-slate-800">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 text-slate-400 hover:text-white p-2 rounded-lg hover:bg-slate-800/80 transition-colors"
            title="Close"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>

          <div className="flex items-center gap-4">
            <div className="relative">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={displayName}
                  className="w-16 h-16 rounded-full object-cover border-2 border-indigo-400/60 shadow-lg"
                />
              ) : (
                <div className="w-16 h-16 rounded-full bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-white font-bold text-2xl border-2 border-indigo-400/40 shadow-lg">
                  {displayName.charAt(0).toUpperCase()}
                </div>
              )}
              <span className="absolute bottom-0 right-0 w-4 h-4 bg-emerald-500 border-2 border-slate-900 rounded-full" title="Active Instructor" />
            </div>

            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-white tracking-tight">{displayName}</h2>
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                  Instructor
                </span>
              </div>
              {classTitle && (
                <p className="text-sm text-slate-400 mt-0.5 flex items-center gap-1.5">
                  <svg className="w-3.5 h-3.5 text-indigo-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                  </svg>
                  {classTitle}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-slate-200">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-10 gap-3 text-slate-400">
              <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
              <p className="text-sm">Loading instructor details...</p>
            </div>
          ) : (
            <>
              {/* What I Teach */}
              <div className="bg-slate-800/60 rounded-xl p-4 border border-slate-700/60">
                <div className="flex items-center gap-2 mb-2 text-indigo-300 text-sm font-semibold tracking-wide uppercase">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                  What I Teach
                </div>
                <p className="text-sm text-slate-200 leading-relaxed">
                  {teaches || 'Computer Science, Systems Architecture & Collaborative Governance'}
                </p>
              </div>

              {/* Bio */}
              <div className="bg-slate-800/60 rounded-xl p-4 border border-slate-700/60">
                <div className="flex items-center gap-2 mb-2 text-indigo-300 text-sm font-semibold tracking-wide uppercase">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                  Instructor Biography
                </div>
                <p className="text-sm text-slate-300 whitespace-pre-line leading-relaxed">
                  {bio ||
                    'Welcome to the course. As your instructor, I guide teams through rigorous collaborative deliverables, consensus peer reviews, and master project milestones.'}
                </p>
              </div>

              {/* Advice & Informational Guidance for Students */}
              <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-4">
                <div className="flex items-center gap-2 mb-2 text-emerald-400 text-sm font-semibold tracking-wide uppercase">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Student Guidance & Information
                </div>
                <p className="text-sm text-emerald-200/90 whitespace-pre-line leading-relaxed">
                  {studentAdvice ||
                    '• Remember: Submitting an invite code places you in Pending Approval until verified.\n• All team proposals require peer quorum and teacher review.\n• Check class deadlines on your dashboard countdown.'}
                </p>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="bg-slate-900/90 p-4 px-6 border-t border-slate-800 flex items-center justify-between">
          {isOwner && onEditIfOwner ? (
            <button
              onClick={() => {
                onClose();
                onEditIfOwner();
              }}
              className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1.5 font-medium px-3 py-1.5 rounded-lg hover:bg-indigo-500/10 transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
              </svg>
              Edit Your Profile & Guidance
            </button>
          ) : (
            <div className="text-xs text-slate-500">
              Verified Instructor Profile
            </div>
          )}

          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-sm font-medium transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
