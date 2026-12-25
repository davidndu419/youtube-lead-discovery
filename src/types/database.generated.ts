export type Json =
  string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '14.18'
  }
  public: {
    Tables: {
      ai_usage: {
        Row: {
          campaign_id: string | null
          comment_id: string | null
          correlation_id: string
          created_at: string
          error_category: string | null
          estimated_cost: number
          fallback_from_provider: string | null
          id: string
          input_tokens: number | null
          latency_ms: number | null
          model: string
          operation_type: string
          outcome: string | null
          output_tokens: number | null
          provider: string
          request_id: string | null
          success: boolean
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          campaign_id?: string | null
          comment_id?: string | null
          correlation_id?: string
          created_at?: string
          error_category?: string | null
          estimated_cost?: number
          fallback_from_provider?: string | null
          id?: string
          input_tokens?: number | null
          latency_ms?: number | null
          model: string
          operation_type: string
          outcome?: string | null
          output_tokens?: number | null
          provider: string
          request_id?: string | null
          success: boolean
          workspace_id: string
        }
        Update: {
          campaign_id?: string | null
          comment_id?: string | null
          correlation_id?: string
          created_at?: string
          error_category?: string | null
          estimated_cost?: number
          fallback_from_provider?: string | null
          id?: string
          input_tokens?: number | null
          latency_ms?: number | null
          model?: string
          operation_type?: string
          outcome?: string | null
          output_tokens?: number | null
          provider?: string
          request_id?: string | null
          success?: boolean
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'ai_usage_campaign_id_fkey'
            columns: ['campaign_id']
            isOneToOne: false
            referencedRelation: 'campaigns'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'ai_usage_comment_id_fkey'
            columns: ['comment_id']
            isOneToOne: false
            referencedRelation: 'comments'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'ai_usage_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      api_quota_usage: {
        Row: {
          charged_estimate: number
          correlation_id: string
          cost_id: string | null
          cost_version: number | null
          created_at: string
          decision: string
          estimated_units: number
          id: string
          idempotency_key: string
          method_name: string
          observed_units: number | null
          outcome: string
          purpose: string
          quota_bucket_id: string | null
          quota_project_id: string | null
          quota_reset_at: string | null
          quota_window_start: string
          reached_google: boolean | null
          reservation_id: string | null
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          charged_estimate?: number
          correlation_id?: string
          cost_id?: string | null
          cost_version?: number | null
          created_at?: string
          decision?: string
          estimated_units: number
          id?: string
          idempotency_key: string
          method_name: string
          observed_units?: number | null
          outcome: string
          purpose: string
          quota_bucket_id?: string | null
          quota_project_id?: string | null
          quota_reset_at?: string | null
          quota_window_start: string
          reached_google?: boolean | null
          reservation_id?: string | null
          workspace_id?: string | null
        }
        Update: {
          charged_estimate?: number
          correlation_id?: string
          cost_id?: string | null
          cost_version?: number | null
          created_at?: string
          decision?: string
          estimated_units?: number
          id?: string
          idempotency_key?: string
          method_name?: string
          observed_units?: number | null
          outcome?: string
          purpose?: string
          quota_bucket_id?: string | null
          quota_project_id?: string | null
          quota_reset_at?: string | null
          quota_window_start?: string
          reached_google?: boolean | null
          reservation_id?: string | null
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'api_quota_usage_cost_id_fkey'
            columns: ['cost_id']
            isOneToOne: false
            referencedRelation: 'quota_method_costs'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'api_quota_usage_quota_bucket_id_fkey'
            columns: ['quota_bucket_id']
            isOneToOne: false
            referencedRelation: 'quota_buckets'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'api_quota_usage_quota_project_id_fkey'
            columns: ['quota_project_id']
            isOneToOne: false
            referencedRelation: 'quota_projects'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'api_quota_usage_reservation_id_fkey'
            columns: ['reservation_id']
            isOneToOne: false
            referencedRelation: 'quota_reservations'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quota_attempt_bucket_project'
            columns: ['quota_bucket_id', 'quota_project_id']
            isOneToOne: false
            referencedRelation: 'quota_buckets'
            referencedColumns: ['id', 'quota_project_id']
          },
        ]
      }
      app_settings: {
        Row: {
          ai_fallback_provider: string | null
          ai_limit: number
          ai_mode_default: string
          ai_primary_provider: string | null
          automatic_ai_fallback: boolean
          automatic_translation: boolean
          created_at: string
          default_publishing_mode: string
          default_reply_language: string
          global_auto_publish_enabled: boolean
          global_publish_pause: boolean
          manual_score_threshold: number
          pause_classification: boolean
          pause_generation: boolean
          preferred_language: string
          translation_auto_fallback: boolean
          translation_char_limit: number
          translation_config_version: number
          translation_enabled: boolean
          translation_fallback_provider: string | null
          translation_outgoing_enabled: boolean
          translation_pause: boolean
          translation_provider: string | null
          translation_request_limit: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          ai_fallback_provider?: string | null
          ai_limit?: number
          ai_mode_default?: string
          ai_primary_provider?: string | null
          automatic_ai_fallback?: boolean
          automatic_translation?: boolean
          created_at?: string
          default_publishing_mode?: string
          default_reply_language?: string
          global_auto_publish_enabled?: boolean
          global_publish_pause?: boolean
          manual_score_threshold?: number
          pause_classification?: boolean
          pause_generation?: boolean
          preferred_language?: string
          translation_auto_fallback?: boolean
          translation_char_limit?: number
          translation_config_version?: number
          translation_enabled?: boolean
          translation_fallback_provider?: string | null
          translation_outgoing_enabled?: boolean
          translation_pause?: boolean
          translation_provider?: string | null
          translation_request_limit?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          ai_fallback_provider?: string | null
          ai_limit?: number
          ai_mode_default?: string
          ai_primary_provider?: string | null
          automatic_ai_fallback?: boolean
          automatic_translation?: boolean
          created_at?: string
          default_publishing_mode?: string
          default_reply_language?: string
          global_auto_publish_enabled?: boolean
          global_publish_pause?: boolean
          manual_score_threshold?: number
          pause_classification?: boolean
          pause_generation?: boolean
          preferred_language?: string
          translation_auto_fallback?: boolean
          translation_char_limit?: number
          translation_config_version?: number
          translation_enabled?: boolean
          translation_fallback_provider?: string | null
          translation_outgoing_enabled?: boolean
          translation_pause?: boolean
          translation_provider?: string | null
          translation_request_limit?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'app_settings_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: true
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_user_id: string | null
          correlation_id: string
          created_at: string
          id: string
          metadata: NonNullable<Json>
          target_id: string | null
          target_type: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          correlation_id?: string
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          target_id?: string | null
          target_type: string
          workspace_id?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          correlation_id?: string
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          target_id?: string | null
          target_type?: string
          workspace_id?: string | null
        }
        Relationships: []
      }
      campaign_comment_evaluations: {
        Row: {
          campaign_comment_id: string
          engine: string
          evaluated_at: string
          explanation: NonNullable<Json>
          id: string
          result: string
          rule_set_id: string
          score: number
          threshold: number
          version_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          campaign_comment_id: string
          engine?: string
          evaluated_at?: string
          explanation: NonNullable<Json>
          id?: string
          result: string
          rule_set_id: string
          score: number
          threshold: number
          version_id: string
          workspace_id: string
        }
        Update: {
          campaign_comment_id?: string
          engine?: string
          evaluated_at?: string
          explanation?: NonNullable<Json>
          id?: string
          result?: string
          rule_set_id?: string
          score?: number
          threshold?: number
          version_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'campaign_comment_evaluations_campaign_comment_id_fkey'
            columns: ['campaign_comment_id']
            isOneToOne: false
            referencedRelation: 'campaign_comments'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'campaign_comment_evaluations_rule_set_id_fkey'
            columns: ['rule_set_id']
            isOneToOne: false
            referencedRelation: 'manual_rule_sets'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'campaign_comment_evaluations_version_id_fkey'
            columns: ['version_id']
            isOneToOne: false
            referencedRelation: 'keyword_profile_versions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'campaign_comment_evaluations_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      campaign_comments: {
        Row: {
          ai_classification: string | null
          ai_current: string | null
          ai_reason: string | null
          campaign_id: string
          comment_id: string
          created_at: string
          decision_source: string
          first_reply_status: string
          id: string
          keyword_profile_version_id: string | null
          manual_score: number | null
          manual_score_explanation: Json | null
          matched_keywords: NonNullable<Json>
          observation_source: string
          person_id: string | null
          processing_status: string
          rule_set_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          ai_classification?: string | null
          ai_current?: string | null
          ai_reason?: string | null
          campaign_id: string
          comment_id: string
          created_at?: string
          decision_source?: string
          first_reply_status?: string
          id?: string
          keyword_profile_version_id?: string | null
          manual_score?: number | null
          manual_score_explanation?: Json | null
          matched_keywords?: NonNullable<Json>
          observation_source?: string
          person_id?: string | null
          processing_status?: string
          rule_set_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          ai_classification?: string | null
          ai_current?: string | null
          ai_reason?: string | null
          campaign_id?: string
          comment_id?: string
          created_at?: string
          decision_source?: string
          first_reply_status?: string
          id?: string
          keyword_profile_version_id?: string | null
          manual_score?: number | null
          manual_score_explanation?: Json | null
          matched_keywords?: NonNullable<Json>
          observation_source?: string
          person_id?: string | null
          processing_status?: string
          rule_set_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'campaign_comments_campaign_id_fkey'
            columns: ['campaign_id']
            isOneToOne: false
            referencedRelation: 'campaigns'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'campaign_comments_comment_id_fkey'
            columns: ['comment_id']
            isOneToOne: false
            referencedRelation: 'comments'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'campaign_comments_keyword_profile_version_id_fkey'
            columns: ['keyword_profile_version_id']
            isOneToOne: false
            referencedRelation: 'keyword_profile_versions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'campaign_comments_person_id_fkey'
            columns: ['person_id']
            isOneToOne: false
            referencedRelation: 'people'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'campaign_comments_rule_set_id_fkey'
            columns: ['rule_set_id']
            isOneToOne: false
            referencedRelation: 'manual_rule_sets'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'campaign_comments_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      campaign_people: {
        Row: {
          campaign_engagement_status: string
          campaign_id: string
          comments_discovered_count: number
          created_at: string
          first_discovered_at: string
          first_reply_status: string
          id: string
          last_discovered_at: string
          person_id: string
          response_received: boolean
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          campaign_engagement_status?: string
          campaign_id: string
          comments_discovered_count?: number
          created_at?: string
          first_discovered_at?: string
          first_reply_status?: string
          id?: string
          last_discovered_at?: string
          person_id: string
          response_received?: boolean
          updated_at?: string
          workspace_id: string
        }
        Update: {
          campaign_engagement_status?: string
          campaign_id?: string
          comments_discovered_count?: number
          created_at?: string
          first_discovered_at?: string
          first_reply_status?: string
          id?: string
          last_discovered_at?: string
          person_id?: string
          response_received?: boolean
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'campaign_people_campaign_id_fkey'
            columns: ['campaign_id']
            isOneToOne: false
            referencedRelation: 'campaigns'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'campaign_people_person_id_fkey'
            columns: ['person_id']
            isOneToOne: false
            referencedRelation: 'people'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'campaign_people_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      campaign_videos: {
        Row: {
          campaign_id: string | null
          comments_fetched: number
          created_at: string
          current_scan_job_id: string | null
          cursor_saved_at: string | null
          deactivated_at: string | null
          id: string
          initial_scan_completed: boolean
          last_error_code: string | null
          last_observed_comment_id: string | null
          last_scan_at: string | null
          last_successful_scan_at: string | null
          new_comments_inserted: number
          newest_comment_at: string | null
          next_page_token: string | null
          next_scan_at: string | null
          pages_fetched: number
          published_at: string | null
          scan_cursor: NonNullable<Json>
          scan_lease_expires_at: string | null
          scan_status: string
          source_data_fetched_at: string | null
          source_data_last_refreshed_at: string | null
          source_data_status: string
          thumbnail_url: string | null
          updated_at: string
          video_channel_id: string | null
          video_channel_title: string | null
          video_description: string | null
          video_title: string | null
          video_url: string
          workspace_id: string
          youtube_video_id: string
        }
        ComputedFields: never
        Insert: {
          campaign_id?: string | null
          comments_fetched?: number
          created_at?: string
          current_scan_job_id?: string | null
          cursor_saved_at?: string | null
          deactivated_at?: string | null
          id?: string
          initial_scan_completed?: boolean
          last_error_code?: string | null
          last_observed_comment_id?: string | null
          last_scan_at?: string | null
          last_successful_scan_at?: string | null
          new_comments_inserted?: number
          newest_comment_at?: string | null
          next_page_token?: string | null
          next_scan_at?: string | null
          pages_fetched?: number
          published_at?: string | null
          scan_cursor?: NonNullable<Json>
          scan_lease_expires_at?: string | null
          scan_status?: string
          source_data_fetched_at?: string | null
          source_data_last_refreshed_at?: string | null
          source_data_status?: string
          thumbnail_url?: string | null
          updated_at?: string
          video_channel_id?: string | null
          video_channel_title?: string | null
          video_description?: string | null
          video_title?: string | null
          video_url: string
          workspace_id: string
          youtube_video_id: string
        }
        Update: {
          campaign_id?: string | null
          comments_fetched?: number
          created_at?: string
          current_scan_job_id?: string | null
          cursor_saved_at?: string | null
          deactivated_at?: string | null
          id?: string
          initial_scan_completed?: boolean
          last_error_code?: string | null
          last_observed_comment_id?: string | null
          last_scan_at?: string | null
          last_successful_scan_at?: string | null
          new_comments_inserted?: number
          newest_comment_at?: string | null
          next_page_token?: string | null
          next_scan_at?: string | null
          pages_fetched?: number
          published_at?: string | null
          scan_cursor?: NonNullable<Json>
          scan_lease_expires_at?: string | null
          scan_status?: string
          source_data_fetched_at?: string | null
          source_data_last_refreshed_at?: string | null
          source_data_status?: string
          thumbnail_url?: string | null
          updated_at?: string
          video_channel_id?: string | null
          video_channel_title?: string | null
          video_description?: string | null
          video_title?: string | null
          video_url?: string
          workspace_id?: string
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'campaign_videos_campaign_id_fkey'
            columns: ['campaign_id']
            isOneToOne: false
            referencedRelation: 'campaigns'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'campaign_videos_campaign_id_workspace_id_fkey'
            columns: ['campaign_id', 'workspace_id']
            isOneToOne: false
            referencedRelation: 'campaigns'
            referencedColumns: ['id', 'workspace_id']
          },
          {
            foreignKeyName: 'campaign_videos_current_job_fk'
            columns: ['current_scan_job_id']
            isOneToOne: false
            referencedRelation: 'scan_jobs'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'campaign_videos_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      campaigns: {
        Row: {
          ai_context: NonNullable<Json>
          ai_revision: number
          auto_detect_language: boolean
          auto_fallback_enabled: boolean
          auto_translate_incoming: boolean | null
          completed_at: string | null
          created_at: string
          created_by: string
          description: string | null
          effective_processing_mode: string
          expected_prospect_language: string | null
          id: string
          initial_scan_completed: boolean
          keyword_profile_id: string | null
          keyword_profile_version_id: string | null
          last_scan_at: string | null
          last_successful_scan_at: string | null
          manual_rule_set_id: string | null
          manual_score_threshold: number
          max_comments_per_scan: number | null
          max_pages_per_scan: number | null
          monitoring_enabled: boolean
          monitoring_interval_minutes: number | null
          monitoring_status: string
          name: string
          next_scan_at: string | null
          paused_at: string | null
          preferred_reply_language: string | null
          processing_mode: string
          publishing_mode: string
          scan_mode: string
          scan_new_comments_only: boolean
          started_at: string | null
          status: string
          stopped_at: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          ai_context?: NonNullable<Json>
          ai_revision?: number
          auto_detect_language?: boolean
          auto_fallback_enabled?: boolean
          auto_translate_incoming?: boolean | null
          completed_at?: string | null
          created_at?: string
          created_by: string
          description?: string | null
          effective_processing_mode?: string
          expected_prospect_language?: string | null
          id?: string
          initial_scan_completed?: boolean
          keyword_profile_id?: string | null
          keyword_profile_version_id?: string | null
          last_scan_at?: string | null
          last_successful_scan_at?: string | null
          manual_rule_set_id?: string | null
          manual_score_threshold?: number
          max_comments_per_scan?: number | null
          max_pages_per_scan?: number | null
          monitoring_enabled?: boolean
          monitoring_interval_minutes?: number | null
          monitoring_status?: string
          name: string
          next_scan_at?: string | null
          paused_at?: string | null
          preferred_reply_language?: string | null
          processing_mode?: string
          publishing_mode?: string
          scan_mode?: string
          scan_new_comments_only?: boolean
          started_at?: string | null
          status?: string
          stopped_at?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          ai_context?: NonNullable<Json>
          ai_revision?: number
          auto_detect_language?: boolean
          auto_fallback_enabled?: boolean
          auto_translate_incoming?: boolean | null
          completed_at?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          effective_processing_mode?: string
          expected_prospect_language?: string | null
          id?: string
          initial_scan_completed?: boolean
          keyword_profile_id?: string | null
          keyword_profile_version_id?: string | null
          last_scan_at?: string | null
          last_successful_scan_at?: string | null
          manual_rule_set_id?: string | null
          manual_score_threshold?: number
          max_comments_per_scan?: number | null
          max_pages_per_scan?: number | null
          monitoring_enabled?: boolean
          monitoring_interval_minutes?: number | null
          monitoring_status?: string
          name?: string
          next_scan_at?: string | null
          paused_at?: string | null
          preferred_reply_language?: string | null
          processing_mode?: string
          publishing_mode?: string
          scan_mode?: string
          scan_new_comments_only?: boolean
          started_at?: string | null
          status?: string
          stopped_at?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'campaigns_keyword_profile_id_fkey'
            columns: ['keyword_profile_id']
            isOneToOne: false
            referencedRelation: 'keyword_profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'campaigns_keyword_profile_version_id_fkey'
            columns: ['keyword_profile_version_id']
            isOneToOne: false
            referencedRelation: 'keyword_profile_versions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'campaigns_manual_rule_set_id_fkey'
            columns: ['manual_rule_set_id']
            isOneToOne: false
            referencedRelation: 'manual_rule_sets'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'campaigns_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      comments: {
        Row: {
          author_channel_id: string | null
          author_display_name: string | null
          author_person_id: string | null
          created_at: string
          detected_language_code: string | null
          id: string
          identity_status: string
          language_code: string | null
          language_confidence: number | null
          language_detected_at: string | null
          language_detection_source: string | null
          language_overridden_at: string | null
          language_overridden_by: string | null
          language_override: string | null
          like_count: number | null
          parent_youtube_comment_id: string | null
          published_at: string
          qualification_status: string
          source_data_fetched_at: string
          source_data_last_refreshed_at: string | null
          source_data_status: string
          text_original: string
          updated_at: string
          updated_at_youtube: string | null
          workspace_id: string
          youtube_comment_id: string
          youtube_thread_id: string
          youtube_video_id: string
        }
        ComputedFields: never
        Insert: {
          author_channel_id?: string | null
          author_display_name?: string | null
          author_person_id?: string | null
          created_at?: string
          detected_language_code?: string | null
          id?: string
          identity_status?: string
          language_code?: string | null
          language_confidence?: number | null
          language_detected_at?: string | null
          language_detection_source?: string | null
          language_overridden_at?: string | null
          language_overridden_by?: string | null
          language_override?: string | null
          like_count?: number | null
          parent_youtube_comment_id?: string | null
          published_at: string
          qualification_status?: string
          source_data_fetched_at?: string
          source_data_last_refreshed_at?: string | null
          source_data_status?: string
          text_original: string
          updated_at?: string
          updated_at_youtube?: string | null
          workspace_id: string
          youtube_comment_id: string
          youtube_thread_id: string
          youtube_video_id: string
        }
        Update: {
          author_channel_id?: string | null
          author_display_name?: string | null
          author_person_id?: string | null
          created_at?: string
          detected_language_code?: string | null
          id?: string
          identity_status?: string
          language_code?: string | null
          language_confidence?: number | null
          language_detected_at?: string | null
          language_detection_source?: string | null
          language_overridden_at?: string | null
          language_overridden_by?: string | null
          language_override?: string | null
          like_count?: number | null
          parent_youtube_comment_id?: string | null
          published_at?: string
          qualification_status?: string
          source_data_fetched_at?: string
          source_data_last_refreshed_at?: string | null
          source_data_status?: string
          text_original?: string
          updated_at?: string
          updated_at_youtube?: string | null
          workspace_id?: string
          youtube_comment_id?: string
          youtube_thread_id?: string
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'comments_author_person_id_fkey'
            columns: ['author_person_id']
            isOneToOne: false
            referencedRelation: 'people'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'comments_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      conversation_messages: {
        Row: {
          author_channel_id: string | null
          author_person_id: string | null
          author_source_language: string | null
          author_source_text: string | null
          conversation_id: string
          created_at: string
          detected_language_code: string | null
          id: string
          language_code: string | null
          language_detected_at: string | null
          language_detection_source: string | null
          language_overridden_at: string | null
          language_overridden_by: string | null
          language_override: string | null
          original_text: string
          parent_youtube_comment_id: string | null
          publication_status: string
          published_at: string
          published_text: string | null
          sender_type: string
          source_data_fetched_at: string | null
          translation_edited_by_user: boolean
          translation_language: string | null
          translation_provider: string | null
          translation_text: string | null
          workspace_id: string
          youtube_comment_id: string
        }
        ComputedFields: never
        Insert: {
          author_channel_id?: string | null
          author_person_id?: string | null
          author_source_language?: string | null
          author_source_text?: string | null
          conversation_id: string
          created_at?: string
          detected_language_code?: string | null
          id?: string
          language_code?: string | null
          language_detected_at?: string | null
          language_detection_source?: string | null
          language_overridden_at?: string | null
          language_overridden_by?: string | null
          language_override?: string | null
          original_text: string
          parent_youtube_comment_id?: string | null
          publication_status: string
          published_at: string
          published_text?: string | null
          sender_type: string
          source_data_fetched_at?: string | null
          translation_edited_by_user?: boolean
          translation_language?: string | null
          translation_provider?: string | null
          translation_text?: string | null
          workspace_id: string
          youtube_comment_id: string
        }
        Update: {
          author_channel_id?: string | null
          author_person_id?: string | null
          author_source_language?: string | null
          author_source_text?: string | null
          conversation_id?: string
          created_at?: string
          detected_language_code?: string | null
          id?: string
          language_code?: string | null
          language_detected_at?: string | null
          language_detection_source?: string | null
          language_overridden_at?: string | null
          language_overridden_by?: string | null
          language_override?: string | null
          original_text?: string
          parent_youtube_comment_id?: string | null
          publication_status?: string
          published_at?: string
          published_text?: string | null
          sender_type?: string
          source_data_fetched_at?: string | null
          translation_edited_by_user?: boolean
          translation_language?: string | null
          translation_provider?: string | null
          translation_text?: string | null
          workspace_id?: string
          youtube_comment_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'conversation_messages_author_person_id_fkey'
            columns: ['author_person_id']
            isOneToOne: false
            referencedRelation: 'people'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'conversation_messages_conversation_id_fkey'
            columns: ['conversation_id']
            isOneToOne: false
            referencedRelation: 'conversations'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'conversation_messages_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      conversations: {
        Row: {
          activated_at: string
          campaign_comment_id: string
          campaign_id: string
          created_at: string
          id: string
          last_checked_at: string | null
          last_message_at: string
          monitored_thread_id: string
          person_id: string
          status: string
          unread_count: number
          updated_at: string
          workspace_id: string
          youtube_thread_id: string
        }
        ComputedFields: never
        Insert: {
          activated_at: string
          campaign_comment_id: string
          campaign_id: string
          created_at?: string
          id?: string
          last_checked_at?: string | null
          last_message_at: string
          monitored_thread_id: string
          person_id: string
          status?: string
          unread_count?: number
          updated_at?: string
          workspace_id: string
          youtube_thread_id: string
        }
        Update: {
          activated_at?: string
          campaign_comment_id?: string
          campaign_id?: string
          created_at?: string
          id?: string
          last_checked_at?: string | null
          last_message_at?: string
          monitored_thread_id?: string
          person_id?: string
          status?: string
          unread_count?: number
          updated_at?: string
          workspace_id?: string
          youtube_thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'conversations_campaign_comment_id_fkey'
            columns: ['campaign_comment_id']
            isOneToOne: false
            referencedRelation: 'campaign_comments'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'conversations_campaign_id_fkey'
            columns: ['campaign_id']
            isOneToOne: false
            referencedRelation: 'campaigns'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'conversations_monitored_thread_id_fkey'
            columns: ['monitored_thread_id']
            isOneToOne: true
            referencedRelation: 'monitored_threads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'conversations_person_id_fkey'
            columns: ['person_id']
            isOneToOne: false
            referencedRelation: 'people'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'conversations_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      deletion_requests: {
        Row: {
          completed_at: string | null
          completion_metadata: NonNullable<Json>
          created_at: string
          id: string
          request_scope: string
          requested_at: string
          requested_by: string
          status: string
          target_id: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          completion_metadata?: NonNullable<Json>
          created_at?: string
          id?: string
          request_scope: string
          requested_at?: string
          requested_by: string
          status?: string
          target_id?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          completed_at?: string | null
          completion_metadata?: NonNullable<Json>
          created_at?: string
          id?: string
          request_scope?: string
          requested_at?: string
          requested_by?: string
          status?: string
          target_id?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'deletion_requests_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      keyword_profile_versions: {
        Row: {
          activated_at: string | null
          created_at: string
          created_by: string
          id: string
          match_configuration: NonNullable<Json>
          profile_id: string
          supported_languages: string[]
          version_number: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          created_at?: string
          created_by: string
          id?: string
          match_configuration?: NonNullable<Json>
          profile_id: string
          supported_languages?: string[]
          version_number: number
          workspace_id: string
        }
        Update: {
          activated_at?: string | null
          created_at?: string
          created_by?: string
          id?: string
          match_configuration?: NonNullable<Json>
          profile_id?: string
          supported_languages?: string[]
          version_number?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'keyword_profile_versions_profile_id_fkey'
            columns: ['profile_id']
            isOneToOne: false
            referencedRelation: 'keyword_profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'keyword_profile_versions_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      keyword_profiles: {
        Row: {
          created_at: string
          created_by: string
          current_version_id: string | null
          description: string | null
          id: string
          is_active: boolean
          name: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          current_version_id?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          current_version_id?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'keyword_profiles_current_version_fk'
            columns: ['current_version_id', 'id']
            isOneToOne: false
            referencedRelation: 'keyword_profile_versions'
            referencedColumns: ['id', 'profile_id']
          },
          {
            foreignKeyName: 'keyword_profiles_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      keyword_version_entries: {
        Row: {
          case_sensitive: boolean
          created_at: string
          enabled: boolean
          hard_exclusion: boolean
          id: string
          is_negative: boolean
          keyword_text: string
          keyword_type: string
          language_code: string
          match_mode: string
          normalized: string | null
          profile_version_id: string
          variant_of_id: string | null
          weight: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          case_sensitive?: boolean
          created_at?: string
          enabled?: boolean
          hard_exclusion?: boolean
          id?: string
          is_negative?: boolean
          keyword_text: string
          keyword_type?: string
          language_code: string
          match_mode?: string
          normalized?: never
          profile_version_id: string
          variant_of_id?: string | null
          weight?: number
          workspace_id: string
        }
        Update: {
          case_sensitive?: boolean
          created_at?: string
          enabled?: boolean
          hard_exclusion?: boolean
          id?: string
          is_negative?: boolean
          keyword_text?: string
          keyword_type?: string
          language_code?: string
          match_mode?: string
          normalized?: never
          profile_version_id?: string
          variant_of_id?: string | null
          weight?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'keyword_version_entries_profile_version_id_fkey'
            columns: ['profile_version_id']
            isOneToOne: false
            referencedRelation: 'keyword_profile_versions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'keyword_version_entries_variant_of_id_fkey'
            columns: ['variant_of_id']
            isOneToOne: false
            referencedRelation: 'keyword_version_entries'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'keyword_version_entries_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      manual_rule_sets: {
        Row: {
          created_at: string
          created_by: string
          id: string
          metadata: NonNullable<Json>
          name: string
          profile_version_id: string | null
          status: string
          threshold: number
          version_number: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          metadata?: NonNullable<Json>
          name: string
          profile_version_id?: string | null
          status?: string
          threshold?: number
          version_number: number
          workspace_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          metadata?: NonNullable<Json>
          name?: string
          profile_version_id?: string | null
          status?: string
          threshold?: number
          version_number?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'manual_rule_sets_profile_version_id_fkey'
            columns: ['profile_version_id']
            isOneToOne: true
            referencedRelation: 'keyword_profile_versions'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'manual_rule_sets_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      manual_rules: {
        Row: {
          configuration: NonNullable<Json>
          created_at: string
          enabled: boolean
          explanation_template: string | null
          id: string
          match_behavior: string
          rule_set_id: string
          signal_key: string
          weight: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          configuration?: NonNullable<Json>
          created_at?: string
          enabled?: boolean
          explanation_template?: string | null
          id?: string
          match_behavior?: string
          rule_set_id: string
          signal_key: string
          weight: number
          workspace_id: string
        }
        Update: {
          configuration?: NonNullable<Json>
          created_at?: string
          enabled?: boolean
          explanation_template?: string | null
          id?: string
          match_behavior?: string
          rule_set_id?: string
          signal_key?: string
          weight?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'manual_rules_rule_set_id_fkey'
            columns: ['rule_set_id']
            isOneToOne: false
            referencedRelation: 'manual_rule_sets'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'manual_rules_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      message_drafts: {
        Row: {
          approved_text: string | null
          approved_text_hash: string | null
          author_source_text: string | null
          conversation_id: string | null
          created_at: string
          created_by: string
          engagement_id: string | null
          expires_at: string | null
          id: string
          source_language: string | null
          source_text: string
          target_language: string | null
          translated_text: string | null
          translation_confirmed_at: string | null
          translation_confirmed_by: string | null
          translation_model: string | null
          translation_provider: string | null
          translation_record_id: string | null
          translation_status: string
          translation_version: number
          updated_at: string
          use_original: boolean
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          approved_text?: string | null
          approved_text_hash?: string | null
          author_source_text?: string | null
          conversation_id?: string | null
          created_at?: string
          created_by: string
          engagement_id?: string | null
          expires_at?: string | null
          id?: string
          source_language?: string | null
          source_text: string
          target_language?: string | null
          translated_text?: string | null
          translation_confirmed_at?: string | null
          translation_confirmed_by?: string | null
          translation_model?: string | null
          translation_provider?: string | null
          translation_record_id?: string | null
          translation_status?: string
          translation_version?: number
          updated_at?: string
          use_original?: boolean
          workspace_id: string
        }
        Update: {
          approved_text?: string | null
          approved_text_hash?: string | null
          author_source_text?: string | null
          conversation_id?: string | null
          created_at?: string
          created_by?: string
          engagement_id?: string | null
          expires_at?: string | null
          id?: string
          source_language?: string | null
          source_text?: string
          target_language?: string | null
          translated_text?: string | null
          translation_confirmed_at?: string | null
          translation_confirmed_by?: string | null
          translation_model?: string | null
          translation_provider?: string | null
          translation_record_id?: string | null
          translation_status?: string
          translation_version?: number
          updated_at?: string
          use_original?: boolean
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'message_drafts_conversation_id_fkey'
            columns: ['conversation_id']
            isOneToOne: false
            referencedRelation: 'conversations'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'message_drafts_engagement_id_fkey'
            columns: ['engagement_id']
            isOneToOne: false
            referencedRelation: 'potential_engagements'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'message_drafts_translation_record_id_fkey'
            columns: ['translation_record_id']
            isOneToOne: false
            referencedRelation: 'translation_records'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'message_drafts_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      monitor_jobs: {
        Row: {
          attempt_count: number
          checkpoint: NonNullable<Json>
          created_at: string
          id: string
          idempotency_key: string
          last_error_code: string | null
          lease_expires_at: string | null
          lease_owner: string | null
          max_attempts: number
          monitored_thread_id: string
          scheduled_for: string
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          checkpoint?: NonNullable<Json>
          created_at?: string
          id?: string
          idempotency_key: string
          last_error_code?: string | null
          lease_expires_at?: string | null
          lease_owner?: string | null
          max_attempts?: number
          monitored_thread_id: string
          scheduled_for?: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          attempt_count?: number
          checkpoint?: NonNullable<Json>
          created_at?: string
          id?: string
          idempotency_key?: string
          last_error_code?: string | null
          lease_expires_at?: string | null
          lease_owner?: string | null
          max_attempts?: number
          monitored_thread_id?: string
          scheduled_for?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'monitor_jobs_monitored_thread_id_fkey'
            columns: ['monitored_thread_id']
            isOneToOne: false
            referencedRelation: 'monitored_threads'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'monitor_jobs_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      monitored_threads: {
        Row: {
          campaign_id: string
          created_at: string
          id: string
          last_checked_at: string | null
          latest_reply_at: string | null
          next_check_at: string | null
          operator_channel: string | null
          operator_reply_job_id: string
          operator_reply_published_at: string
          original_comment_id: string
          person_id: string
          polling_priority: number
          reply_count: number
          status: string
          top_level_youtube_thread_id: string
          tracked_channel: string | null
          updated_at: string
          workspace_id: string
          youtube_video_id: string
        }
        ComputedFields: never
        Insert: {
          campaign_id: string
          created_at?: string
          id?: string
          last_checked_at?: string | null
          latest_reply_at?: string | null
          next_check_at?: string | null
          operator_channel?: string | null
          operator_reply_job_id: string
          operator_reply_published_at: string
          original_comment_id: string
          person_id: string
          polling_priority?: number
          reply_count?: number
          status?: string
          top_level_youtube_thread_id: string
          tracked_channel?: string | null
          updated_at?: string
          workspace_id: string
          youtube_video_id: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          id?: string
          last_checked_at?: string | null
          latest_reply_at?: string | null
          next_check_at?: string | null
          operator_channel?: string | null
          operator_reply_job_id?: string
          operator_reply_published_at?: string
          original_comment_id?: string
          person_id?: string
          polling_priority?: number
          reply_count?: number
          status?: string
          top_level_youtube_thread_id?: string
          tracked_channel?: string | null
          updated_at?: string
          workspace_id?: string
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'monitored_threads_campaign_id_fkey'
            columns: ['campaign_id']
            isOneToOne: false
            referencedRelation: 'campaigns'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'monitored_threads_operator_reply_job_id_fkey'
            columns: ['operator_reply_job_id']
            isOneToOne: false
            referencedRelation: 'reply_jobs'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'monitored_threads_original_comment_id_fkey'
            columns: ['original_comment_id']
            isOneToOne: false
            referencedRelation: 'comments'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'monitored_threads_person_id_fkey'
            columns: ['person_id']
            isOneToOne: false
            referencedRelation: 'people'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'monitored_threads_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      notification_deliveries: {
        Row: {
          attempt_count: number
          channel: string
          created_at: string
          delivered_at: string | null
          id: string
          last_attempt_at: string | null
          last_error_code: string | null
          notification_id: string
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          channel: string
          created_at?: string
          delivered_at?: string | null
          id?: string
          last_attempt_at?: string | null
          last_error_code?: string | null
          notification_id: string
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          attempt_count?: number
          channel?: string
          created_at?: string
          delivered_at?: string | null
          id?: string
          last_attempt_at?: string | null
          last_error_code?: string | null
          notification_id?: string
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'notification_deliveries_notification_id_fkey'
            columns: ['notification_id']
            isOneToOne: false
            referencedRelation: 'notifications'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'notification_deliveries_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      notification_preferences: {
        Row: {
          created_at: string
          event_type: string
          id: string
          in_app_enabled: boolean
          push_enabled: boolean
          updated_at: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          in_app_enabled?: boolean
          push_enabled?: boolean
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          in_app_enabled?: boolean
          push_enabled?: boolean
          updated_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'notification_preferences_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      notifications: {
        Row: {
          body: string
          campaign_id: string | null
          conversation_id: string | null
          created_at: string
          event_key: string
          event_type: string
          id: string
          person_id: string | null
          read_at: string | null
          title: string
          user_id: string
          workspace_id: string
          youtube_comment_id: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          campaign_id?: string | null
          conversation_id?: string | null
          created_at?: string
          event_key: string
          event_type: string
          id?: string
          person_id?: string | null
          read_at?: string | null
          title: string
          user_id: string
          workspace_id: string
          youtube_comment_id?: string | null
        }
        Update: {
          body?: string
          campaign_id?: string | null
          conversation_id?: string | null
          created_at?: string
          event_key?: string
          event_type?: string
          id?: string
          person_id?: string | null
          read_at?: string | null
          title?: string
          user_id?: string
          workspace_id?: string
          youtube_comment_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'notifications_campaign_id_fkey'
            columns: ['campaign_id']
            isOneToOne: false
            referencedRelation: 'campaigns'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'notifications_conversation_id_fkey'
            columns: ['conversation_id']
            isOneToOne: false
            referencedRelation: 'conversations'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'notifications_person_id_fkey'
            columns: ['person_id']
            isOneToOne: false
            referencedRelation: 'people'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'notifications_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      people: {
        Row: {
          avatar_url: string | null
          channel_published_at: string | null
          channel_title: string | null
          channel_url: string | null
          country: string | null
          created_at: string
          custom_url: string | null
          description: string | null
          display_name: string | null
          first_discovered_at: string
          id: string
          last_discovered_at: string
          profile_data_status: string
          profile_fetched_at: string | null
          profile_last_refreshed_at: string | null
          refresh_requested_at: string | null
          updated_at: string
          workspace_id: string
          youtube_channel_id: string
          youtube_handle: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          channel_published_at?: string | null
          channel_title?: string | null
          channel_url?: string | null
          country?: string | null
          created_at?: string
          custom_url?: string | null
          description?: string | null
          display_name?: string | null
          first_discovered_at?: string
          id?: string
          last_discovered_at?: string
          profile_data_status?: string
          profile_fetched_at?: string | null
          profile_last_refreshed_at?: string | null
          refresh_requested_at?: string | null
          updated_at?: string
          workspace_id: string
          youtube_channel_id: string
          youtube_handle?: string | null
        }
        Update: {
          avatar_url?: string | null
          channel_published_at?: string | null
          channel_title?: string | null
          channel_url?: string | null
          country?: string | null
          created_at?: string
          custom_url?: string | null
          description?: string | null
          display_name?: string | null
          first_discovered_at?: string
          id?: string
          last_discovered_at?: string
          profile_data_status?: string
          profile_fetched_at?: string | null
          profile_last_refreshed_at?: string | null
          refresh_requested_at?: string | null
          updated_at?: string
          workspace_id?: string
          youtube_channel_id?: string
          youtube_handle?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'people_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      potential_engagements: {
        Row: {
          author_snapshot_at: string | null
          campaign_comment_id: string
          created_at: string
          discovery_evaluation_id: string | null
          first_reply_state: string
          id: string
          observed_author_name: string | null
          qualification_source: string
          qualified_at: string
          reviewed_at: string | null
          status: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          author_snapshot_at?: string | null
          campaign_comment_id: string
          created_at?: string
          discovery_evaluation_id?: string | null
          first_reply_state?: string
          id?: string
          observed_author_name?: string | null
          qualification_source: string
          qualified_at?: string
          reviewed_at?: string | null
          status?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          author_snapshot_at?: string | null
          campaign_comment_id?: string
          created_at?: string
          discovery_evaluation_id?: string | null
          first_reply_state?: string
          id?: string
          observed_author_name?: string | null
          qualification_source?: string
          qualified_at?: string
          reviewed_at?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'potential_engagements_campaign_comment_id_fkey'
            columns: ['campaign_comment_id']
            isOneToOne: true
            referencedRelation: 'campaign_comments'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'potential_engagements_discovery_evaluation_id_fkey'
            columns: ['discovery_evaluation_id']
            isOneToOne: false
            referencedRelation: 'campaign_comment_evaluations'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'potential_engagements_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth_ciphertext: string
          created_at: string
          encryption_key_version: string
          endpoint: string
          id: string
          p256dh_ciphertext: string
          revoked_at: string | null
          status: string
          updated_at: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          auth_ciphertext: string
          created_at?: string
          encryption_key_version: string
          endpoint: string
          id?: string
          p256dh_ciphertext: string
          revoked_at?: string | null
          status?: string
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          auth_ciphertext?: string
          created_at?: string
          encryption_key_version?: string
          endpoint?: string
          id?: string
          p256dh_ciphertext?: string
          revoked_at?: string | null
          status?: string
          updated_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'push_subscriptions_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      quota_allocations: {
        Row: {
          active: boolean
          allocated_units: number
          campaign_id: string | null
          created_at: string
          effective_from: string
          effective_to: string | null
          id: string
          quota_bucket_id: string
          quota_project_id: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          allocated_units: number
          campaign_id?: string | null
          created_at?: string
          effective_from: string
          effective_to?: string | null
          id?: string
          quota_bucket_id: string
          quota_project_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          active?: boolean
          allocated_units?: number
          campaign_id?: string | null
          created_at?: string
          effective_from?: string
          effective_to?: string | null
          id?: string
          quota_bucket_id?: string
          quota_project_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'quota_allocations_campaign_id_fkey'
            columns: ['campaign_id']
            isOneToOne: false
            referencedRelation: 'campaigns'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quota_allocations_quota_bucket_id_fkey'
            columns: ['quota_bucket_id']
            isOneToOne: false
            referencedRelation: 'quota_buckets'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quota_allocations_quota_project_id_fkey'
            columns: ['quota_project_id']
            isOneToOne: false
            referencedRelation: 'quota_projects'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quota_allocations_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      quota_buckets: {
        Row: {
          bucket_key: string
          configured_limit: number
          created_at: string
          effective_from: string
          effective_to: string | null
          id: string
          limit_model: string
          official_source_url: string
          quota_project_id: string
          source_checked_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          bucket_key: string
          configured_limit: number
          created_at?: string
          effective_from: string
          effective_to?: string | null
          id?: string
          limit_model: string
          official_source_url: string
          quota_project_id: string
          source_checked_at: string
          version: number
        }
        Update: {
          bucket_key?: string
          configured_limit?: number
          created_at?: string
          effective_from?: string
          effective_to?: string | null
          id?: string
          limit_model?: string
          official_source_url?: string
          quota_project_id?: string
          source_checked_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: 'quota_buckets_quota_project_id_fkey'
            columns: ['quota_project_id']
            isOneToOne: false
            referencedRelation: 'quota_projects'
            referencedColumns: ['id']
          },
        ]
      }
      quota_method_costs: {
        Row: {
          call_count_units: number
          created_at: string
          effective_from: string
          effective_to: string | null
          estimated_units: number
          id: string
          method_name: string
          official_source_url: string
          quota_bucket_id: string
          source_checked_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          call_count_units?: number
          created_at?: string
          effective_from: string
          effective_to?: string | null
          estimated_units: number
          id?: string
          method_name: string
          official_source_url: string
          quota_bucket_id: string
          source_checked_at?: string
          version: number
        }
        Update: {
          call_count_units?: number
          created_at?: string
          effective_from?: string
          effective_to?: string | null
          estimated_units?: number
          id?: string
          method_name?: string
          official_source_url?: string
          quota_bucket_id?: string
          source_checked_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: 'quota_method_costs_quota_bucket_id_fkey'
            columns: ['quota_bucket_id']
            isOneToOne: false
            referencedRelation: 'quota_buckets'
            referencedColumns: ['id']
          },
        ]
      }
      quota_projects: {
        Row: {
          active: boolean
          created_at: string
          id: string
          last_reconciled_at: string | null
          limits_verified_at: string | null
          planning_budget: number
          project_identifier: string
          quota_timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          last_reconciled_at?: string | null
          limits_verified_at?: string | null
          planning_budget: number
          project_identifier: string
          quota_timezone?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          last_reconciled_at?: string | null
          limits_verified_at?: string | null
          planning_budget?: number
          project_identifier?: string
          quota_timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      quota_reconciliation_logs: {
        Row: {
          actor_user_id: string | null
          app_recorded_units: number
          correlation_id: string
          created_at: string
          external_observed_units: number
          id: string
          quota_bucket_id: string
          quota_project_id: string
          reporting_window_end: string
          reporting_window_start: string
          source: string
          variance_units: number
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          app_recorded_units: number
          correlation_id?: string
          created_at?: string
          external_observed_units: number
          id?: string
          quota_bucket_id: string
          quota_project_id: string
          reporting_window_end: string
          reporting_window_start: string
          source: string
          variance_units: number
          workspace_id?: string | null
        }
        Update: {
          actor_user_id?: string | null
          app_recorded_units?: number
          correlation_id?: string
          created_at?: string
          external_observed_units?: number
          id?: string
          quota_bucket_id?: string
          quota_project_id?: string
          reporting_window_end?: string
          reporting_window_start?: string
          source?: string
          variance_units?: number
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'quota_reconciliation_bucket_project'
            columns: ['quota_bucket_id', 'quota_project_id']
            isOneToOne: false
            referencedRelation: 'quota_buckets'
            referencedColumns: ['id', 'quota_project_id']
          },
          {
            foreignKeyName: 'quota_reconciliation_logs_quota_bucket_id_fkey'
            columns: ['quota_bucket_id']
            isOneToOne: false
            referencedRelation: 'quota_buckets'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quota_reconciliation_logs_quota_project_id_fkey'
            columns: ['quota_project_id']
            isOneToOne: false
            referencedRelation: 'quota_projects'
            referencedColumns: ['id']
          },
        ]
      }
      quota_reservations: {
        Row: {
          consumed_units: number
          correlation_id: string
          created_at: string
          expires_at: string
          id: string
          job_id: string | null
          purpose: string
          quota_bucket_id: string
          quota_project_id: string
          release_reason: string | null
          released_units: number
          reply_job_id: string | null
          reservation_key: string
          reserved_units: number
          state: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          consumed_units?: number
          correlation_id?: string
          created_at?: string
          expires_at: string
          id?: string
          job_id?: string | null
          purpose?: string
          quota_bucket_id: string
          quota_project_id: string
          release_reason?: string | null
          released_units?: number
          reply_job_id?: string | null
          reservation_key: string
          reserved_units: number
          state?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          consumed_units?: number
          correlation_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          job_id?: string | null
          purpose?: string
          quota_bucket_id?: string
          quota_project_id?: string
          release_reason?: string | null
          released_units?: number
          reply_job_id?: string | null
          reservation_key?: string
          reserved_units?: number
          state?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'quota_reservations_job_id_workspace_id_fkey'
            columns: ['job_id', 'workspace_id']
            isOneToOne: false
            referencedRelation: 'scan_jobs'
            referencedColumns: ['id', 'workspace_id']
          },
          {
            foreignKeyName: 'quota_reservations_quota_bucket_id_fkey'
            columns: ['quota_bucket_id']
            isOneToOne: false
            referencedRelation: 'quota_buckets'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quota_reservations_quota_bucket_id_quota_project_id_fkey'
            columns: ['quota_bucket_id', 'quota_project_id']
            isOneToOne: false
            referencedRelation: 'quota_buckets'
            referencedColumns: ['id', 'quota_project_id']
          },
          {
            foreignKeyName: 'quota_reservations_quota_project_id_fkey'
            columns: ['quota_project_id']
            isOneToOne: false
            referencedRelation: 'quota_projects'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'quota_reservations_reply_job_id_workspace_id_fkey'
            columns: ['reply_job_id', 'workspace_id']
            isOneToOne: false
            referencedRelation: 'reply_jobs'
            referencedColumns: ['id', 'workspace_id']
          },
          {
            foreignKeyName: 'quota_reservations_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      reply_jobs: {
        Row: {
          ai_origin: string | null
          attempt_count: number
          author_source_language: string | null
          author_source_text: string | null
          authorization_revision: string | null
          campaign_id: string
          checkpoint: NonNullable<Json>
          conversation_id: string | null
          correlation_id: string
          created_at: string
          dispatched_at: string | null
          draft_id: string | null
          due_at: string
          engagement_id: string | null
          generated_by: string
          id: string
          idempotency_key: string
          language_code: string | null
          last_error: string | null
          lease: string | null
          lease_until: string | null
          operator_channel: string | null
          original_comment_id: string
          parent_youtube_comment_id: string
          person_id: string | null
          published_at: string | null
          published_text: string | null
          publishing_status: string
          reply_type: string
          requested_by: string | null
          reservation_id: string | null
          source_text: string
          target_language: string | null
          translation_edited_by_user: boolean
          translation_model: string | null
          translation_origin: string | null
          translation_provider: string | null
          updated_at: string
          workspace_id: string
          youtube_published_comment_id: string | null
        }
        ComputedFields: never
        Insert: {
          ai_origin?: string | null
          attempt_count?: number
          author_source_language?: string | null
          author_source_text?: string | null
          authorization_revision?: string | null
          campaign_id: string
          checkpoint?: NonNullable<Json>
          conversation_id?: string | null
          correlation_id?: string
          created_at?: string
          dispatched_at?: string | null
          draft_id?: string | null
          due_at?: string
          engagement_id?: string | null
          generated_by: string
          id?: string
          idempotency_key: string
          language_code?: string | null
          last_error?: string | null
          lease?: string | null
          lease_until?: string | null
          operator_channel?: string | null
          original_comment_id: string
          parent_youtube_comment_id: string
          person_id?: string | null
          published_at?: string | null
          published_text?: string | null
          publishing_status?: string
          reply_type?: string
          requested_by?: string | null
          reservation_id?: string | null
          source_text: string
          target_language?: string | null
          translation_edited_by_user?: boolean
          translation_model?: string | null
          translation_origin?: string | null
          translation_provider?: string | null
          updated_at?: string
          workspace_id: string
          youtube_published_comment_id?: string | null
        }
        Update: {
          ai_origin?: string | null
          attempt_count?: number
          author_source_language?: string | null
          author_source_text?: string | null
          authorization_revision?: string | null
          campaign_id?: string
          checkpoint?: NonNullable<Json>
          conversation_id?: string | null
          correlation_id?: string
          created_at?: string
          dispatched_at?: string | null
          draft_id?: string | null
          due_at?: string
          engagement_id?: string | null
          generated_by?: string
          id?: string
          idempotency_key?: string
          language_code?: string | null
          last_error?: string | null
          lease?: string | null
          lease_until?: string | null
          operator_channel?: string | null
          original_comment_id?: string
          parent_youtube_comment_id?: string
          person_id?: string | null
          published_at?: string | null
          published_text?: string | null
          publishing_status?: string
          reply_type?: string
          requested_by?: string | null
          reservation_id?: string | null
          source_text?: string
          target_language?: string | null
          translation_edited_by_user?: boolean
          translation_model?: string | null
          translation_origin?: string | null
          translation_provider?: string | null
          updated_at?: string
          workspace_id?: string
          youtube_published_comment_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'reply_jobs_campaign_id_fkey'
            columns: ['campaign_id']
            isOneToOne: false
            referencedRelation: 'campaigns'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'reply_jobs_conversation_id_fkey'
            columns: ['conversation_id']
            isOneToOne: false
            referencedRelation: 'conversations'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'reply_jobs_draft_id_fkey'
            columns: ['draft_id']
            isOneToOne: true
            referencedRelation: 'message_drafts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'reply_jobs_engagement_id_fkey'
            columns: ['engagement_id']
            isOneToOne: false
            referencedRelation: 'potential_engagements'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'reply_jobs_original_comment_id_fkey'
            columns: ['original_comment_id']
            isOneToOne: false
            referencedRelation: 'comments'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'reply_jobs_person_id_fkey'
            columns: ['person_id']
            isOneToOne: false
            referencedRelation: 'people'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'reply_jobs_reservation_id_fkey'
            columns: ['reservation_id']
            isOneToOne: false
            referencedRelation: 'quota_reservations'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'reply_jobs_translation_origin_fkey'
            columns: ['translation_origin']
            isOneToOne: false
            referencedRelation: 'translation_records'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'reply_jobs_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      retention_jobs: {
        Row: {
          action: string
          attempt_count: number
          created_at: string
          id: string
          lease_until: string | null
          outcome_metadata: NonNullable<Json>
          retention_policy_id: string
          scheduled_for: string
          source_entity_id: string
          source_entity_type: string
          status: string
          ticket: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          attempt_count?: number
          created_at?: string
          id?: string
          lease_until?: string | null
          outcome_metadata?: NonNullable<Json>
          retention_policy_id: string
          scheduled_for: string
          source_entity_id: string
          source_entity_type: string
          status?: string
          ticket?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          action?: string
          attempt_count?: number
          created_at?: string
          id?: string
          lease_until?: string | null
          outcome_metadata?: NonNullable<Json>
          retention_policy_id?: string
          scheduled_for?: string
          source_entity_id?: string
          source_entity_type?: string
          status?: string
          ticket?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'retention_jobs_retention_policy_id_fkey'
            columns: ['retention_policy_id']
            isOneToOne: false
            referencedRelation: 'retention_policies'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'retention_jobs_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      retention_policies: {
        Row: {
          action: string
          classification: string | null
          created_at: string
          delete_within: string | null
          dependencies: string | null
          effective_from: string
          effective_to: string | null
          id: string
          policy_basis: string
          policy_url: string | null
          policy_version: string
          purpose: string | null
          refresh_within: string | null
          source_data_type: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          classification?: string | null
          created_at?: string
          delete_within?: string | null
          dependencies?: string | null
          effective_from: string
          effective_to?: string | null
          id?: string
          policy_basis: string
          policy_url?: string | null
          policy_version: string
          purpose?: string | null
          refresh_within?: string | null
          source_data_type: string
          workspace_id?: string | null
        }
        Update: {
          action?: string
          classification?: string | null
          created_at?: string
          delete_within?: string | null
          dependencies?: string | null
          effective_from?: string
          effective_to?: string | null
          id?: string
          policy_basis?: string
          policy_url?: string | null
          policy_version?: string
          purpose?: string | null
          refresh_within?: string | null
          source_data_type?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'retention_policies_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      scan_job_events: {
        Row: {
          checkpoint: Json | null
          created_at: string
          error_code: string | null
          event_type: string
          id: string
          metadata: NonNullable<Json>
          scan_job_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          checkpoint?: Json | null
          created_at?: string
          error_code?: string | null
          event_type: string
          id?: string
          metadata?: NonNullable<Json>
          scan_job_id: string
          workspace_id: string
        }
        Update: {
          checkpoint?: Json | null
          created_at?: string
          error_code?: string | null
          event_type?: string
          id?: string
          metadata?: NonNullable<Json>
          scan_job_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'scan_job_events_scan_job_id_fkey'
            columns: ['scan_job_id']
            isOneToOne: false
            referencedRelation: 'scan_jobs'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'scan_job_events_scan_job_id_workspace_id_fkey'
            columns: ['scan_job_id', 'workspace_id']
            isOneToOne: false
            referencedRelation: 'scan_jobs'
            referencedColumns: ['id', 'workspace_id']
          },
          {
            foreignKeyName: 'scan_job_events_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      scan_jobs: {
        Row: {
          attempt_count: number
          campaign_id: string | null
          campaign_video_id: string
          checkpoint: NonNullable<Json>
          comments_fetched: number
          correlation_id: string
          created_at: string
          failures: number
          finished_at: string | null
          id: string
          idempotency_key: string
          job_type: string
          last_error_code: string | null
          last_error_message: string | null
          lease_expires_at: string | null
          lease_owner: string | null
          max_attempts: number
          new_comments_inserted: number
          next_page_token: string | null
          page_limit: number
          pages_completed: number
          quota_estimate: number
          requested_by: string | null
          reservation_id: string | null
          scan_mode: string
          scheduled_for: string
          started_at: string | null
          status: string
          updated_at: string
          workspace_id: string
          youtube_video_id: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          campaign_id?: string | null
          campaign_video_id: string
          checkpoint?: NonNullable<Json>
          comments_fetched?: number
          correlation_id?: string
          created_at?: string
          failures?: number
          finished_at?: string | null
          id?: string
          idempotency_key: string
          job_type: string
          last_error_code?: string | null
          last_error_message?: string | null
          lease_expires_at?: string | null
          lease_owner?: string | null
          max_attempts?: number
          new_comments_inserted?: number
          next_page_token?: string | null
          page_limit?: number
          pages_completed?: number
          quota_estimate?: number
          requested_by?: string | null
          reservation_id?: string | null
          scan_mode?: string
          scheduled_for?: string
          started_at?: string | null
          status?: string
          updated_at?: string
          workspace_id: string
          youtube_video_id: string
        }
        Update: {
          attempt_count?: number
          campaign_id?: string | null
          campaign_video_id?: string
          checkpoint?: NonNullable<Json>
          comments_fetched?: number
          correlation_id?: string
          created_at?: string
          failures?: number
          finished_at?: string | null
          id?: string
          idempotency_key?: string
          job_type?: string
          last_error_code?: string | null
          last_error_message?: string | null
          lease_expires_at?: string | null
          lease_owner?: string | null
          max_attempts?: number
          new_comments_inserted?: number
          next_page_token?: string | null
          page_limit?: number
          pages_completed?: number
          quota_estimate?: number
          requested_by?: string | null
          reservation_id?: string | null
          scan_mode?: string
          scheduled_for?: string
          started_at?: string | null
          status?: string
          updated_at?: string
          workspace_id?: string
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'scan_jobs_campaign_id_fkey'
            columns: ['campaign_id']
            isOneToOne: false
            referencedRelation: 'campaigns'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'scan_jobs_campaign_video_id_campaign_id_workspace_id_fkey'
            columns: ['campaign_video_id', 'campaign_id', 'workspace_id']
            isOneToOne: false
            referencedRelation: 'campaign_videos'
            referencedColumns: ['id', 'campaign_id', 'workspace_id']
          },
          {
            foreignKeyName: 'scan_jobs_campaign_video_id_fkey'
            columns: ['campaign_video_id']
            isOneToOne: false
            referencedRelation: 'campaign_videos'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'scan_jobs_campaign_video_id_workspace_id_youtube_video_id_fkey'
            columns: ['campaign_video_id', 'workspace_id', 'youtube_video_id']
            isOneToOne: false
            referencedRelation: 'campaign_videos'
            referencedColumns: ['id', 'workspace_id', 'youtube_video_id']
          },
          {
            foreignKeyName: 'scan_jobs_reservation_id_fkey'
            columns: ['reservation_id']
            isOneToOne: false
            referencedRelation: 'quota_reservations'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'scan_jobs_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      translation_records: {
        Row: {
          config_version: number
          created_at: string
          detected_source_language: string | null
          detection_confidence: number | null
          error_category: string | null
          id: string
          model: string
          normalization_version: number
          provider: string
          retention_expires_at: string | null
          source_entity_id: string
          source_entity_type: string
          source_language: string
          source_text_hash: string
          status: string
          superseded_at: string | null
          target_language: string
          translated_text: string | null
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          config_version?: number
          created_at?: string
          detected_source_language?: string | null
          detection_confidence?: number | null
          error_category?: string | null
          id?: string
          model: string
          normalization_version?: number
          provider: string
          retention_expires_at?: string | null
          source_entity_id: string
          source_entity_type: string
          source_language: string
          source_text_hash: string
          status?: string
          superseded_at?: string | null
          target_language: string
          translated_text?: string | null
          updated_at?: string
          workspace_id: string
        }
        Update: {
          config_version?: number
          created_at?: string
          detected_source_language?: string | null
          detection_confidence?: number | null
          error_category?: string | null
          id?: string
          model?: string
          normalization_version?: number
          provider?: string
          retention_expires_at?: string | null
          source_entity_id?: string
          source_entity_type?: string
          source_language?: string
          source_text_hash?: string
          status?: string
          superseded_at?: string | null
          target_language?: string
          translated_text?: string | null
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'translation_records_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      translation_usage: {
        Row: {
          billable_character_estimate: number
          cache_hit: boolean
          character_count: number
          comment_id: string | null
          conversation_id: string | null
          correlation_id: string
          created_at: string
          error_category: string | null
          estimated_cost: number
          fallback_from_provider: string | null
          id: string
          latency_ms: number | null
          model: string
          operation_type: string
          provider: string
          provider_reported_count: number | null
          provider_reported_limit: number | null
          request_id: string | null
          source_language: string
          success: boolean
          target_language: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          billable_character_estimate?: number
          cache_hit?: boolean
          character_count?: number
          comment_id?: string | null
          conversation_id?: string | null
          correlation_id?: string
          created_at?: string
          error_category?: string | null
          estimated_cost?: number
          fallback_from_provider?: string | null
          id?: string
          latency_ms?: number | null
          model: string
          operation_type?: string
          provider: string
          provider_reported_count?: number | null
          provider_reported_limit?: number | null
          request_id?: string | null
          source_language: string
          success: boolean
          target_language: string
          workspace_id: string
        }
        Update: {
          billable_character_estimate?: number
          cache_hit?: boolean
          character_count?: number
          comment_id?: string | null
          conversation_id?: string | null
          correlation_id?: string
          created_at?: string
          error_category?: string | null
          estimated_cost?: number
          fallback_from_provider?: string | null
          id?: string
          latency_ms?: number | null
          model?: string
          operation_type?: string
          provider?: string
          provider_reported_count?: number | null
          provider_reported_limit?: number | null
          request_id?: string | null
          source_language?: string
          success?: boolean
          target_language?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'translation_usage_comment_id_fkey'
            columns: ['comment_id']
            isOneToOne: false
            referencedRelation: 'comments'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'translation_usage_conversation_id_fkey'
            columns: ['conversation_id']
            isOneToOne: false
            referencedRelation: 'conversations'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'translation_usage_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      user_profiles: {
        Row: {
          created_at: string
          initial_workspace_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          initial_workspace_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          initial_workspace_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'user_profiles_initial_workspace_id_fkey'
            columns: ['initial_workspace_id']
            isOneToOne: true
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      workspace_members: {
        Row: {
          created_at: string
          id: string
          role: string
          updated_at: string
          user_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: string
          updated_at?: string
          user_id: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: string
          updated_at?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'workspace_members_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      workspaces: {
        Row: {
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      youtube_connections: {
        Row: {
          access_token_expires_at: string | null
          channel_avatar_url: string | null
          channel_title: string | null
          connected_by_user_id: string
          connection_status: string
          created_at: string
          credential_revision: string
          encrypted_refresh_token: string | null
          encryption_key_version: string | null
          granted_scopes: string[]
          id: string
          last_verified_at: string | null
          updated_at: string
          workspace_id: string
          youtube_channel_id: string
        }
        ComputedFields: never
        Insert: {
          access_token_expires_at?: string | null
          channel_avatar_url?: string | null
          channel_title?: string | null
          connected_by_user_id: string
          connection_status?: string
          created_at?: string
          credential_revision?: string
          encrypted_refresh_token?: string | null
          encryption_key_version?: string | null
          granted_scopes?: string[]
          id?: string
          last_verified_at?: string | null
          updated_at?: string
          workspace_id: string
          youtube_channel_id: string
        }
        Update: {
          access_token_expires_at?: string | null
          channel_avatar_url?: string | null
          channel_title?: string | null
          connected_by_user_id?: string
          connection_status?: string
          created_at?: string
          credential_revision?: string
          encrypted_refresh_token?: string | null
          encryption_key_version?: string | null
          granted_scopes?: string[]
          id?: string
          last_verified_at?: string | null
          updated_at?: string
          workspace_id?: string
          youtube_channel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'youtube_connections_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: false
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
      youtube_quota_outcomes: {
        Row: {
          attempt_id: string
          created_at: string
          http_status: number | null
          latency_ms: number
          outcome: string
          reached_google: boolean | null
          retry_after_seconds: number | null
          retryable: boolean
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          created_at?: string
          http_status?: number | null
          latency_ms: number
          outcome: string
          reached_google?: boolean | null
          retry_after_seconds?: number | null
          retryable: boolean
        }
        Update: {
          attempt_id?: string
          created_at?: string
          http_status?: number | null
          latency_ms?: number
          outcome?: string
          reached_google?: boolean | null
          retry_after_seconds?: number | null
          retryable?: boolean
        }
        Relationships: [
          {
            foreignKeyName: 'youtube_quota_outcomes_attempt_id_fkey'
            columns: ['attempt_id']
            isOneToOne: true
            referencedRelation: 'api_quota_usage'
            referencedColumns: ['id']
          },
        ]
      }
      youtube_workload_controls: {
        Row: {
          changed_by_user_id: string | null
          connection_revision: string
          created_at: string
          pause_all: boolean
          pause_monitoring: boolean
          pause_publishing: boolean
          pause_scanning: boolean
          reason: string | null
          revoke_until: string | null
          thread_poll_minutes: number
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          changed_by_user_id?: string | null
          connection_revision?: string
          created_at?: string
          pause_all?: boolean
          pause_monitoring?: boolean
          pause_publishing?: boolean
          pause_scanning?: boolean
          reason?: string | null
          revoke_until?: string | null
          thread_poll_minutes?: number
          updated_at?: string
          workspace_id: string
        }
        Update: {
          changed_by_user_id?: string | null
          connection_revision?: string
          created_at?: string
          pause_all?: boolean
          pause_monitoring?: boolean
          pause_publishing?: boolean
          pause_scanning?: boolean
          reason?: string | null
          revoke_until?: string | null
          thread_poll_minutes?: number
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'youtube_workload_controls_workspace_id_fkey'
            columns: ['workspace_id']
            isOneToOne: true
            referencedRelation: 'workspaces'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      activate_keyword_version: {
        Args: { p_version: string }
        Returns: undefined
      }
      archive_keyword_profile: {
        Args: { p_profile: string }
        Returns: undefined
      }
      assign_keyword_profile: {
        Args: { p_campaign: string; p_profile: string }
        Returns: undefined
      }
      backfill_prospects: { Args: { p_workspace: string }; Returns: Json }
      campaign_relevance: {
        Args: { p_campaign: string; p_filter?: string; p_offset?: number }
        Returns: Json
      }
      claim_person_refresh: {
        Args: { p_actor: string; p_person: string; p_workspace: string }
        Returns: string
      }
      ensure_user_workspace: {
        Args: Record<PropertyKey, never>
        Returns: {
          role: string
          workspace_id: string
        }[]
      }
      has_workspace_capability: {
        Args: { p_capability: string; p_workspace_id: string }
        Returns: boolean
      }
      is_workspace_member: {
        Args: { p_workspace_id: string }
        Returns: boolean
      }
      keyword_catalog: {
        Args: { p_profile?: string; p_workspace: string }
        Returns: Json
      }
      log_auth_event: { Args: { p_action: string }; Returns: undefined }
      phase2a_activate_project: {
        Args: {
          p_general: number
          p_identifier: string
          p_search: number
          p_upload: number
        }
        Returns: string
      }
      phase2a_admit: {
        Args: {
          p_actor: string
          p_correlation: string
          p_method: string
          p_preflight_error?: string
          p_project: string
          p_purpose: string
          p_revision: string
          p_workspace: string
        }
        Returns: Json
      }
      phase2a_connection_refresh: {
        Args: {
          p_actor: string
          p_avatar: string
          p_ciphertext: string
          p_correlation: string
          p_expires: string
          p_key_version: string
          p_reauthorize: boolean
          p_revision: string
          p_scopes: string[]
          p_title: string
          p_workspace: string
        }
        Returns: boolean
      }
      phase2a_connection_save: {
        Args: {
          p_actor: string
          p_avatar: string
          p_channel: string
          p_ciphertext: string
          p_correlation: string
          p_expires: string
          p_key_version: string
          p_revision: string
          p_scopes: string[]
          p_title: string
          p_workspace: string
        }
        Returns: undefined
      }
      phase2a_controls: {
        Args: {
          p_actor: string
          p_all: boolean
          p_correlation: string
          p_monitoring: boolean
          p_publishing: boolean
          p_scanning: boolean
          p_workspace: string
        }
        Returns: undefined
      }
      phase2a_disconnect: {
        Args: { p_actor: string; p_correlation: string; p_workspace: string }
        Returns: Json
      }
      phase2a_disconnect_finish: {
        Args: {
          p_actor: string
          p_connection: string
          p_correlation: string
          p_result: string
          p_revision: string
          p_workspace: string
        }
        Returns: undefined
      }
      phase2a_finish_attempt: {
        Args: {
          p_attempt: string
          p_latency: number
          p_outcome: string
          p_retry_after: number
          p_retryable: boolean
          p_status: number
        }
        Returns: undefined
      }
      phase2a_oauth_consume: {
        Args: { p_hash: string }
        Returns: {
          actor_id: string
          revision: string
          verifier: string
          workspace_id: string
        }[]
      }
      phase2a_oauth_start: {
        Args: {
          p_actor: string
          p_correlation: string
          p_hash: string
          p_verifier: string
          p_workspace: string
        }
        Returns: undefined
      }
      phase2a_reconcile: {
        Args: {
          p_actor: string
          p_bucket: string
          p_correlation: string
          p_day: string
          p_observed: number
          p_project: string
          p_workspace: string
        }
        Returns: Json
      }
      phase2a_status: {
        Args: { p_actor: string; p_project: string; p_workspace: string }
        Returns: Json
      }
      phase2b_admit: {
        Args: {
          p_job: string
          p_key: string
          p_method: string
          p_owner: string
          p_preflight_error: string
          p_project: string
          p_revision: string
        }
        Returns: Json
      }
      phase2b_cancel: {
        Args: { p_actor: string; p_job: string; p_workspace: string }
        Returns: undefined
      }
      phase2b_claim: {
        Args: { p_job: string; p_owner: string; p_workspace: string }
        Returns: Json
      }
      phase2b_control: {
        Args: {
          p_actor: string
          p_control: string
          p_correlation: string
          p_paused: boolean
          p_workspace: string
        }
        Returns: undefined
      }
      phase2b_failure: {
        Args: {
          p_after: number
          p_code: string
          p_job: string
          p_owner: string
          p_retry: boolean
        }
        Returns: undefined
      }
      phase2b_guard: {
        Args: { p_actor: string; p_project: string; p_workspace: string }
        Returns: Json
      }
      phase2b_page: {
        Args: {
          p_cursor: Json
          p_index: number
          p_job: string
          p_owner: string
          p_rows: Json
          p_threads: boolean
        }
        Returns: Json
      }
      phase2b_queue: {
        Args: {
          p_actor: string
          p_correlation: string
          p_mode: string
          p_pages: number
          p_resume?: boolean
          p_video: string
          p_workspace: string
        }
        Returns: string
      }
      phase2b_reserve: {
        Args: { p_job: string; p_owner: string; p_project: string }
        Returns: Json
      }
      phase2b_scan_credential: {
        Args: {
          p_ciphertext: string
          p_expires: string
          p_job: string
          p_owner: string
          p_reauthorize: boolean
          p_revision: string
          p_scopes: string[]
          p_version: string
        }
        Returns: string
      }
      phase2b_tick: { Args: { p_ticket: string }; Returns: Json }
      phase2b_video: {
        Args: {
          p_channel: string
          p_job: string
          p_owner: string
          p_published: string
          p_title: string
        }
        Returns: undefined
      }
      phase3_action: {
        Args: {
          p_action: string
          p_actor: string
          p_campaign: string
          p_correlation: string
          p_input: Json
          p_workspace: string
        }
        Returns: string
      }
      phase6: {
        Args: { p_action?: string; p_data?: Json; p_workspace: string }
        Returns: Json
      }
      phase6_worker: {
        Args: { op: string; p?: Json; ticket: string }
        Returns: Json
      }
      phase7: {
        Args: { p_action?: string; p_data?: Json; p_workspace: string }
        Returns: Json
      }
      phase7_worker: {
        Args: { op: string; p?: Json; ticket: string }
        Returns: Json
      }
      phase8_admit: {
        Args: {
          p_error: string
          p_job: string
          p_method: string
          p_owner: string
          p_project: string
          p_revision: string
        }
        Returns: Json
      }
      phase8_claim: { Args: { p_ticket: string }; Returns: Json }
      phase8_consent_event: {
        Args: {
          p_actor: string
          p_complete: boolean
          p_correlation: string
          p_workspace: string
        }
        Returns: undefined
      }
      phase8_failure: {
        Args: { p_code: string; p_job: string; p_owner: string }
        Returns: undefined
      }
      phase8_inbox: {
        Args: {
          p_actor: string
          p_id: string
          p_kind: string
          p_offset: number
          p_search: string
          p_workspace: string
        }
        Returns: Json
      }
      phase8_observe: {
        Args: {
          p_monitor: string
          p_next: string
          p_owner: string
          p_rows: Json
        }
        Returns: undefined
      }
      phase8_published: {
        Args: { p_id: string; p_job: string; p_lease: string; p_time: string }
        Returns: undefined
      }
      phase8_recheck: {
        Args: { p_actor: string; p_job: string; p_workspace: string }
        Returns: undefined
      }
      phase8_reserve: {
        Args: { p_job: string; p_owner: string; p_project: string }
        Returns: undefined
      }
      phase8_submit: {
        Args: {
          p_ack: boolean
          p_actor: string
          p_follow: boolean
          p_key: string
          p_publish: boolean
          p_target: string
          p_text: string
          p_workspace: string
        }
        Returns: Json
      }
      phase9: {
        Args: { p_action?: string; p_data?: Json; p_workspace: string }
        Returns: Json
      }
      phase9_held: { Args: { p_workspace: string }; Returns: boolean }
      phase9_history: { Args: { p_workspace: string }; Returns: Json }
      phase9_refresh: {
        Args: { p_action: string; p_data?: Json; p_ticket: string }
        Returns: Json
      }
      prospect_page: {
        Args: {
          p_campaign?: string
          p_candidate?: string
          p_filter?: string
          p_kind: string
          p_offset?: number
          p_person?: string
          p_search?: string
          p_workspace: string
        }
        Returns: Json
      }
      reprocess_campaign_comments: {
        Args: { p_campaign: string }
        Returns: Json
      }
      review_prospect: {
        Args: { p_id: string; p_status: string; p_workspace: string }
        Returns: undefined
      }
      save_keyword_draft: {
        Args: {
          p_description: string
          p_draft?: string
          p_entries: Json
          p_name: string
          p_profile?: string
          p_question_enabled: boolean
          p_question_weight: number
          p_threshold: number
          p_workspace: string
        }
        Returns: string
      }
      set_workspace_member_role: {
        Args: {
          p_member_user_id: string
          p_role: string
          p_workspace_id: string
        }
        Returns: undefined
      }
      workspace_role: { Args: { p_workspace_id: string }; Returns: string }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] &
        DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] &
        DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
