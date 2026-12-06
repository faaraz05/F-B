
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "activity_log": {
                  Row: {
                    "action": string,"at": string,"changes": Json | null,"created_at": string,"entity": string,"entity_id": string,"id": number,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"at"?: string,"changes"?: Json | null,"created_at"?: string,"entity": string,"entity_id": string,"id"?: never,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"at"?: string,"changes"?: Json | null,"created_at"?: string,"entity"?: string,"entity_id"?: string,"id"?: never,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"customer_prices": {
                  Row: {
                    "active": boolean,"created_at": string,"customer_id": number,"id": number,"price": number,"product_id": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"customer_id": number,"id"?: never,"price": number,"product_id": number,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"customer_id"?: number,"id"?: never,"price"?: number,"product_id"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customer_prices_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customer_prices_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customer_prices_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_finished_goods_stock"
      referencedColumns: ["product_id"]
    }
                  ]
                },"customers": {
                  Row: {
                    "active": boolean,"contact": string | null,"created_at": string,"credit_limit": number,"delivery_address": string | null,"gst_no": string | null,"id": number,"name": string,"opening_bal": number,"payment_terms": string | null,"route_id": number | null,"type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"contact"?: string | null,"created_at"?: string,"credit_limit"?: number,"delivery_address"?: string | null,"gst_no"?: string | null,"id"?: never,"name": string,"opening_bal"?: number,"payment_terms"?: string | null,"route_id"?: number | null,"type": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"contact"?: string | null,"created_at"?: string,"credit_limit"?: number,"delivery_address"?: string | null,"gst_no"?: string | null,"id"?: never,"name"?: string,"opening_bal"?: number,"payment_terms"?: string | null,"route_id"?: number | null,"type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customers_route_id_fkey"
      columns: ["route_id"]
isOneToOne: false
      referencedRelation: "routes"
      referencedColumns: ["id"]
    }
                  ]
                },"employees": {
                  Row: {
                    "active": boolean,"created_at": string,"id": number,"job_title": string | null,"name": string,"phone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"job_title"?: string | null,"name": string,"phone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"job_title"?: string | null,"name"?: string,"phone"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"finished_goods_movements": {
                  Row: {
                    "batch_id": number | null,"client_request_id": string | null,"created_at": string,"id": number,"product_id": number,"qty": number,"reason": string | null,"source_id": number | null,"source_table": string,"type": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id"?: number | null,"client_request_id"?: string | null,"created_at"?: string,"id"?: never,"product_id": number,"qty": number,"reason"?: string | null,"source_id"?: number | null,"source_table": string,"type": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "batch_id"?: number | null,"client_request_id"?: string | null,"created_at"?: string,"id"?: never,"product_id"?: number,"qty"?: number,"reason"?: string | null,"source_id"?: number | null,"source_table"?: string,"type"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "finished_goods_movements_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "finished_goods_movements_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_finished_goods_stock"
      referencedColumns: ["product_id"]
    }
                  ]
                },"product_prices": {
                  Row: {
                    "changed_by": string | null,"created_at": string,"effective_from": string,"id": number,"price": number,"product_id": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_by"?: string | null,"created_at"?: string,"effective_from"?: string,"id"?: never,"price": number,"product_id": number,"updated_at"?: string
                  }
                  Update: {
                    "changed_by"?: string | null,"created_at"?: string,"effective_from"?: string,"id"?: never,"price"?: number,"product_id"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_prices_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_prices_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "v_finished_goods_stock"
      referencedColumns: ["product_id"]
    }
                  ]
                },"products": {
                  Row: {
                    "active": boolean,"created_at": string,"id": number,"name": string,"price": number,"recyclable": boolean,"shelf_life_days": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"name": string,"price": number,"recyclable"?: boolean,"shelf_life_days": number,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"name"?: string,"price"?: number,"recyclable"?: boolean,"shelf_life_days"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "active": boolean,"created_at": string,"employee_id": number | null,"id": number,"role": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"employee_id"?: number | null,"id"?: never,"role": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"employee_id"?: number | null,"id"?: never,"role"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_employee_id_fkey"
      columns: ["employee_id"]
isOneToOne: true
      referencedRelation: "employees"
      referencedColumns: ["id"]
    }
                  ]
                },"purchase_items": {
                  Row: {
                    "created_at": string,"id": number,"line_total": number | null,"material_id": number,"purchase_id": number,"qty": number,"rate": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"line_total"?: never,"material_id": number,"purchase_id": number,"qty": number,"rate": number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"line_total"?: never,"material_id"?: number,"purchase_id"?: number,"qty"?: number,"rate"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "purchase_items_material_id_fkey"
      columns: ["material_id"]
isOneToOne: false
      referencedRelation: "raw_materials"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "purchase_items_material_id_fkey"
      columns: ["material_id"]
isOneToOne: false
      referencedRelation: "v_raw_material_stock"
      referencedColumns: ["material_id"]
    },{
      foreignKeyName: "purchase_items_purchase_id_fkey"
      columns: ["purchase_id"]
isOneToOne: false
      referencedRelation: "purchases"
      referencedColumns: ["id"]
    }
                  ]
                },"purchases": {
                  Row: {
                    "bill_no": string,"client_request_id": string | null,"created_at": string,"created_by": string | null,"id": number,"notes": string | null,"purchase_date": string,"supplier_id": number,"total": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bill_no": string,"client_request_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: never,"notes"?: string | null,"purchase_date": string,"supplier_id": number,"total"?: number,"updated_at"?: string
                  }
                  Update: {
                    "bill_no"?: string,"client_request_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: never,"notes"?: string | null,"purchase_date"?: string,"supplier_id"?: number,"total"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "purchases_supplier_id_fkey"
      columns: ["supplier_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["id"]
    }
                  ]
                },"raw_material_movements": {
                  Row: {
                    "batch_id": number | null,"client_request_id": string | null,"created_at": string,"id": number,"material_id": number,"qty": number,"reason": string | null,"source_id": number | null,"source_table": string,"type": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id"?: number | null,"client_request_id"?: string | null,"created_at"?: string,"id"?: never,"material_id": number,"qty": number,"reason"?: string | null,"source_id"?: number | null,"source_table": string,"type": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "batch_id"?: number | null,"client_request_id"?: string | null,"created_at"?: string,"id"?: never,"material_id"?: number,"qty"?: number,"reason"?: string | null,"source_id"?: number | null,"source_table"?: string,"type"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "raw_material_movements_material_id_fkey"
      columns: ["material_id"]
isOneToOne: false
      referencedRelation: "raw_materials"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "raw_material_movements_material_id_fkey"
      columns: ["material_id"]
isOneToOne: false
      referencedRelation: "v_raw_material_stock"
      referencedColumns: ["material_id"]
    }
                  ]
                },"raw_materials": {
                  Row: {
                    "active": boolean,"created_at": string,"id": number,"name": string,"reorder_level": number,"unit": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"name": string,"reorder_level"?: number,"unit": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"name"?: string,"reorder_level"?: number,"unit"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"recipe_items": {
                  Row: {
                    "created_at": string,"id": number,"material_id": number,"qty_per_100_pieces": number,"recipe_id": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"material_id": number,"qty_per_100_pieces": number,"recipe_id": number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"material_id"?: number,"qty_per_100_pieces"?: number,"recipe_id"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recipe_items_material_id_fkey"
      columns: ["material_id"]
isOneToOne: false
      referencedRelation: "raw_materials"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recipe_items_material_id_fkey"
      columns: ["material_id"]
isOneToOne: false
      referencedRelation: "v_raw_material_stock"
      referencedColumns: ["material_id"]
    },{
      foreignKeyName: "recipe_items_recipe_id_fkey"
      columns: ["recipe_id"]
isOneToOne: false
      referencedRelation: "recipes"
      referencedColumns: ["id"]
    }
                  ]
                },"recipes": {
                  Row: {
                    "active": boolean,"created_at": string,"id": number,"notes": string | null,"product_id": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"notes"?: string | null,"product_id": number,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"notes"?: string | null,"product_id"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recipes_product_id_fkey"
      columns: ["product_id"]
isOneToOne: true
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recipes_product_id_fkey"
      columns: ["product_id"]
isOneToOne: true
      referencedRelation: "v_finished_goods_stock"
      referencedColumns: ["product_id"]
    }
                  ]
                },"routes": {
                  Row: {
                    "active": boolean,"created_at": string,"id": number,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: never,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"suppliers": {
                  Row: {
                    "active": boolean,"address": string | null,"created_at": string,"gst_no": string | null,"id": number,"name": string,"phone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"address"?: string | null,"created_at"?: string,"gst_no"?: string | null,"id"?: never,"name": string,"phone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"address"?: string | null,"created_at"?: string,"gst_no"?: string | null,"id"?: never,"name"?: string,"phone"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "v_finished_goods_stock": {
                  Row: {
                    "active": boolean,"name": string,"product_id": number,"recyclable": boolean,"shelf_life_days": number,"stock_qty": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"v_raw_material_stock": {
                  Row: {
                    "active": boolean,"material_id": number,"name": string,"reorder_level": number,"stock_qty": number | null,"unit": string
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "adjust_stock":
{ Args: { "p_client_request_id"?: string,"p_item_id": number,"p_kind": string,"p_qty": number,"p_reason": string }; Returns: number
                           },
"change_price":
{ Args: { "p_price": number,"p_product_id": number }; Returns: number
                           },
"create_purchase":
{ Args: { "p_bill_no": string,"p_client_request_id"?: string,"p_items": Json,"p_notes"?: string,"p_purchase_date": string,"p_supplier_id": number }; Returns: number
                           },
"get_my_profile":
{ Args: Record<PropertyKey, never>; Returns: {
              "active": boolean,"employee_id": number,"employee_name": string,"role": string,"user_id": string
            }[]
                           },
"health_ping":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"latest_rate":
{ Args: { "p_material_id": number }; Returns: number
                           },
"set_customer_price":
{ Args: { "p_active"?: boolean,"p_customer_id": number,"p_price": number,"p_product_id": number }; Returns: number
                           },
"set_opening_stock":
{ Args: { "p_client_request_id"?: string,"p_material_id": number,"p_qty": number }; Returns: number
                           }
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

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
